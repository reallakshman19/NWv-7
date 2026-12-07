// Independent mode state. Cross-tab updates reconcile within the same IndexedDB
// read/write transaction. A late disk read or older tab cannot erase new reports.
const DB='NWHomeCache',STORE='mode-state';
let opening=null;
const queues=new Map(),memory=new Map(),listeners=new Map();
let channel=null;
function subscribeChannel(){
  if(channel||typeof BroadcastChannel==='undefined')return;
  try{channel=new BroadcastChannel('nw.home.state.v1');channel.onmessage=({data})=>{
    if(typeof data?.key!=='string')return;
    const handlers=listeners.get(data.key);if(!handlers?.size)return;
    void readDisk(data.key).then(value=>{if(value!=null)for(const listener of handlers)listener(value);});
  };}catch{/* synchronization is optional */}
}
export function subscribeHomeState(key,listener){
  subscribeChannel();
  if(!listeners.has(key))listeners.set(key,new Set());
  const handlers=listeners.get(key);handlers.add(listener);
  const storageEvent=e=>{if(e.key===key){const value=readLegacy(key);if(value!=null)listener(value);}};
  globalThis.addEventListener?.('storage',storageEvent);
  return()=>{handlers.delete(listener);if(!handlers.size)listeners.delete(key);globalThis.removeEventListener?.('storage',storageEvent);if(!listeners.size&&channel){channel.close();channel=null;}};
}
function open(){
  if(!globalThis.indexedDB)return Promise.reject(Error('IndexedDB unavailable'));
  if(!opening)opening=new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1);let settled=false;
    const fail=()=>{if(!settled){settled=true;clearTimeout(deadline);reject(Error('Home storage unavailable'));}};
    const deadline=setTimeout(fail,2500);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);};
    request.onerror=fail;request.onblocked=fail;
    request.onsuccess=()=>{const db=request.result;if(settled){db.close();return;}settled=true;clearTimeout(deadline);db.onversionchange=()=>{db.close();opening=null;};resolve(db);};
  }).catch(error=>{opening=null;throw error;});
  return opening;
}
function readLegacy(key){try{return JSON.parse(localStorage.getItem(key));}catch{return null;}}
async function readDisk(key){
  try{const db=await open();return await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readonly'),request=tx.objectStore(STORE).get(key);
    tx.oncomplete=()=>resolve(request.result??readLegacy(key));tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });}catch{return readLegacy(key);}
}
async function reconcileDisk(key,value,merge){
  const db=await open();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),request=store.get(key);let committed=value;
    request.onsuccess=()=>{try{const previous=request.result??readLegacy(key);committed=previous!=null&&merge?merge(previous,value):value;store.put(committed,key);}catch(error){reject(error);tx.abort();}};
    tx.oncomplete=()=>resolve(committed);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
}
export async function readHomeState(key){return memory.get(key)??await readDisk(key);}
export function readHomeMemory(key){return memory.get(key)||null;}
export function writeHomeState(key,value,{fallback=value,merge}={}){
  const initial=memory.has(key)&&merge?merge(memory.get(key),value):value;
  memory.set(key,initial);
  const previous=queues.get(key)||Promise.resolve();
  const next=previous.catch(()=>{}).then(async()=>{
    let committed,kind;
    try{committed=await reconcileDisk(key,initial,merge);kind='indexeddb';try{localStorage.removeItem(key);}catch{/* legacy cleanup optional */}}
    catch{
      try{const legacy=readLegacy(key);committed=legacy!=null&&merge?merge(legacy,initial):initial;
        const reduced=typeof fallback==='function'?fallback(committed):fallback;
        localStorage.setItem(key,JSON.stringify(reduced));kind='localstorage';
      }catch{committed=initial;kind='memory';}
    }
    // Do not replace a newer queued in-memory value with an earlier commit.
    if(memory.get(key)===initial)memory.set(key,committed);
    else if(merge)memory.set(key,merge(committed,memory.get(key)));
    if(kind==='indexeddb')try{channel?.postMessage({key});}catch{/* advisory */}
    return kind;
  });
  queues.set(key,next);
  void next.finally(()=>{if(queues.get(key)===next)queues.delete(key);});
  return next;
}
