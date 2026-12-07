// Independent home cache; transactions resolve only after commit.
const DB='NWHomeCache',STORE='mode-state';
let opening=null;
const queues=new Map(),memory=new Map();
function open(){
  if(!globalThis.indexedDB)return Promise.reject(Error('IndexedDB unavailable'));
  if(!opening)opening=new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1);let settled=false;
    const fail=()=>{if(!settled){settled=true;reject(Error('Home storage unavailable'));}};
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);};
    request.onerror=fail;request.onblocked=fail;
    request.onsuccess=()=>{const db=request.result;if(settled){db.close();return;}settled=true;db.onversionchange=()=>{db.close();opening=null;};resolve(db);};
  }).catch(error=>{opening=null;throw error;});
  return opening;
}
async function transaction(mode,operation){
  const db=await open();
  return new Promise((resolve,reject)=>{
    let tx,request;
    try{tx=db.transaction(STORE,mode);request=operation(tx.objectStore(STORE));}catch(error){reject(error);return;}
    tx.oncomplete=()=>resolve(request.result);
    tx.onerror=()=>reject(tx.error||Error('Storage transaction failed'));
    tx.onabort=()=>reject(tx.error||Error('Storage transaction cancelled'));
  });
}
function readLegacy(key){try{return JSON.parse(localStorage.getItem(key));}catch{return null;}}
export async function readHomeState(key){
  if(memory.has(key))return memory.get(key);
  try{const value=await transaction('readonly',store=>store.get(key));return memory.get(key)??value??readLegacy(key);}
  catch{return memory.get(key)??readLegacy(key);}
}
export function readHomeMemory(key){return memory.get(key)||null;}
export function writeHomeState(key,value,{fallback=value}={}){
  memory.set(key,value);
  const previous=queues.get(key)||Promise.resolve();
  const next=previous.catch(()=>{}).then(async()=>{
    try{await transaction('readwrite',store=>store.put(value,key));try{localStorage.removeItem(key);}catch{/* legacy cleanup optional */}return 'indexeddb';}
    catch{try{localStorage.setItem(key,JSON.stringify(fallback));return 'localstorage';}catch{return 'memory';}}
  });
  queues.set(key,next);
  void next.finally(()=>{if(queues.get(key)===next)queues.delete(key);});
  return next;
}
