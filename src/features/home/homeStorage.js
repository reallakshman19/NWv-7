// Independent mode state. Cross-tab updates reconcile within the same IndexedDB
// read/write transaction. A late disk read or older tab cannot erase new reports.
const DB='NWHomeCache',STORE='mode-state';
let opening=null;
const queues=new Map(),memory=new Map(),listeners=new Map(),mergers=new Map();
export function reconcileHomeCopies(primary,secondary,merge){
  if(primary==null)return secondary;if(secondary==null)return primary;
  return merge?merge(primary,secondary):primary;
}
let channel=null;
function subscribeChannel(){
  if(channel||typeof BroadcastChannel==='undefined')return;
  try{channel=new BroadcastChannel('nw.home.state.v1');channel.onmessage=({data})=>{
    if(typeof data?.key!=='string')return;
    const handlers=listeners.get(data.key);if(!handlers?.size)return;
    void readDisk(data.key,mergers.get(data.key)).then(value=>{if(value!=null){const next=reconcileHomeCopies(memory.get(data.key),value,mergers.get(data.key));memory.set(data.key,next);for(const listener of handlers)listener(next);}});
  };}catch{/* synchronization is optional */}
}
export function subscribeHomeState(key,listener,merge){
  if(merge)mergers.set(key,merge);
  subscribeChannel();
  if(!listeners.has(key))listeners.set(key,new Set());
  const handlers=listeners.get(key);handlers.add(listener);
  const storageEvent=e=>{if(e.key===key){const value=readLegacy(key);if(value!=null){const next=reconcileHomeCopies(memory.get(key),value,mergers.get(key));memory.set(key,next);listener(next);}}};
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
function transactionDeadline(tx,reject){
  // A suspended or stalled device database must not strand a save or restore.
  return setTimeout(()=>{try{tx.abort();}catch{/* may have already completed */}reject(Error('Home storage transaction timed out'));},5000);
}
async function readDisk(key,merge){
  try{const db=await open();return await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readonly'),request=tx.objectStore(STORE).get(key);
    const timer=transactionDeadline(tx,reject);
    tx.oncomplete=()=>{clearTimeout(timer);resolve(reconcileHomeCopies(request.result,readLegacy(key),merge));};tx.onerror=()=>{clearTimeout(timer);reject(tx.error);};tx.onabort=()=>{clearTimeout(timer);reject(tx.error);};
  });}catch{return readLegacy(key);}
}
async function reconcileDisk(key,value,merge){
  const db=await open();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),request=store.get(key);let committed=value;
    const timer=transactionDeadline(tx,reject);
    request.onsuccess=()=>{try{const previous=reconcileHomeCopies(request.result,readLegacy(key),merge);committed=previous!=null&&merge?merge(previous,value):value;store.put(committed,key);}catch(error){reject(error);tx.abort();}};
    tx.oncomplete=()=>{clearTimeout(timer);resolve(committed);};tx.onerror=()=>{clearTimeout(timer);reject(tx.error);};tx.onabort=()=>{clearTimeout(timer);reject(tx.error);};
  });
}
export async function readHomeState(key,merge){if(merge)mergers.set(key,merge);const reconcile=mergers.get(key);const disk=await readDisk(key,reconcile);const next=reconcileHomeCopies(memory.get(key),disk,reconcile);if(next!=null)memory.set(key,next);return next;}
export function readHomeMemory(key){return memory.get(key)||null;}
export function writeHomeState(key,value,{fallback=value,merge}={}){
  if(merge)mergers.set(key,merge);
  const initial=memory.has(key)&&merge?merge(memory.get(key),value):value;
  memory.set(key,initial);
  const previous=queues.get(key)||Promise.resolve();
  const next=previous.catch(()=>{}).then(async()=>{
    let committed,kind;
    try{const legacyBefore=readLegacy(key);committed=await reconcileDisk(key,initial,merge);kind='indexeddb';try{if(JSON.stringify(readLegacy(key))===JSON.stringify(legacyBefore))localStorage.removeItem(key);}catch{/* legacy cleanup optional */}}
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
  const release=()=>{if(queues.get(key)===next)queues.delete(key);};
  void next.then(release,release);
  return next;
}
