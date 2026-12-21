// Personal-device series storage. No server uploads or public quote publication.
const database='nw-market-authorized-history';
function open(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(database,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('series',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
export async function historyOperation(mode,operation){
  const db=await open();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('series',mode),request=operation(tx.objectStore('series'));
    tx.oncomplete=()=>resolve(request.result);
    tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('History transaction aborted'));
  });}finally{db.close();}
}
export const readHistories=()=>historyOperation('readonly',s=>s.getAll());
export const writeHistory=series=>historyOperation('readwrite',s=>s.put({...series,id:[series.instrumentKey,series.interval,series.priceBasis].join('|')}));
export const deleteHistory=id=>historyOperation('readwrite',s=>s.delete(id));
