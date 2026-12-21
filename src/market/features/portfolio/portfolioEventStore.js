import {normalizePortfolioEvent} from './portfolioEvents.js';
const DB='nw-market-portfolio-events';
function open(){return new Promise((resolve,reject)=>{
  const q=indexedDB.open(DB,1);q.onupgradeneeded=()=>q.result.createObjectStore('events',{keyPath:'key'});
  q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
});}
export async function readEvents(portfolioId){
  const db=await open();try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('events','readonly'),q=tx.objectStore('events').getAll(IDBKeyRange.bound(portfolioId+'|',portfolioId+'|\uffff'));
    tx.oncomplete=()=>resolve(q.result.map(r=>r.event));tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
}
export async function saveEvents(portfolioId,raw){
  if(!Array.isArray(raw)||!raw.length)throw new Error('No events to save');
  const events=raw.map(normalizePortfolioEvent),ids=new Map();
  for(const e of events){const prior=ids.get(e.id);if(prior&&JSON.stringify(prior)!==JSON.stringify(e))throw new Error('Conflicting event ID '+e.id);ids.set(e.id,e);}
  const db=await open();try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('events','readwrite'),store=tx.objectStore('events');let added=0,skipped=0,conflicts=0;
    for(const e of ids.values()){
      const key=portfolioId+'|'+e.id,q=store.get(key);q.onsuccess=()=>{
        if(q.result){JSON.stringify(q.result.event)===JSON.stringify(e)?skipped++:conflicts++;return;}
        store.put({key,event:e});added++;
      };
    }
    tx.oncomplete=()=>resolve({added,skipped,conflicts});tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('Event save aborted'));
  });}finally{db.close();}
}
export async function removeEvent(portfolioId,id){
  const db=await open();try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('events','readwrite');tx.objectStore('events').delete(portfolioId+'|'+id);
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('Event delete aborted'));
  });}finally{db.close();}
}

// Remove staged events only for a newly generated restore ID.
export async function deletePortfolioEvents(portfolioId){
  const db=await open();try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('events','readwrite');
    tx.objectStore('events').delete(IDBKeyRange.bound(portfolioId+'|',portfolioId+'|\uffff'));
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('Staged event cleanup aborted'));
  });}finally{db.close();}
}
