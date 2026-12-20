import { useSyncExternalStore, useEffect } from 'react';
import { openDB } from '../../../services/indexedDbCache.js';
import { EMPTY_MASTER, mergeMaster, buildMasterSearch, normalizeEquityCsv, normalizeAmfiDirectory, normalizeFundDirectory } from './instrumentMaster.js';
import { acquireDirectoryPage } from './catalogAcquisition.js';

const KEY='market-instrument-master-v1';
let snapshot={master:EMPTY_MASTER,warning:null,loaded:false};
let search=buildMasterSearch([]), loading, queue=Promise.resolve();
const listeners=new Set();
const publish=(master,warning=null)=>{
  snapshot={master,warning,loaded:true};
  search=buildMasterSearch(master.records);
  listeners.forEach(fn=>fn());
};
const subscribe=fn=>{listeners.add(fn);return ()=>listeners.delete(fn);};
const getSnapshot=()=>snapshot;
const valid=value=>value && Array.isArray(value.records) && Array.isArray(value.conflicts) &&
  Array.isArray(value.pages) && Array.isArray(value.imports);
async function transaction(batch,receipt,clear=false) {
  const db=await openDB();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('cache',batch||clear?'readwrite':'readonly'), store=tx.objectStore('cache');
      const req=store.get(KEY); let next;
      req.onsuccess=()=>{
        const prior=valid(req.result)?req.result:EMPTY_MASTER;
        next=clear?EMPTY_MASTER:batch?mergeMaster(prior,batch,receipt):prior;
        if (clear) store.delete(KEY);
        else if (batch) store.put(next,KEY);
      };
      tx.oncomplete=()=>resolve(next);
      tx.onerror=()=>reject(tx.error);
      tx.onabort=()=>reject(tx.error??new Error('Catalogue transaction aborted'));
    });
  } finally {db.close();}
}
export function loadMaster() {
  if (!loading) loading=transaction().then(value=>publish(value)).catch(error=>publish(snapshot.master,'Local database unavailable: '+error.message));
  return loading;
}
export function useInstrumentMaster() {
  const state=useSyncExternalStore(subscribe,getSnapshot,getSnapshot);
  useEffect(()=>{void loadMaster();},[]);
  return state;
}
export function searchInstrumentMaster(query,options) {return search(query,options);}
async function inWorker(data) {
  if (typeof Worker==='undefined') {
    if (data.kind==='page') return acquireDirectoryPage(data.offset,data.limit,data.timeoutMs);
    return {batch:(data.venue==='MFapi'?normalizeFundDirectory(JSON.parse(data.csv),data.checkedAt):data.venue==='AMFI'?normalizeAmfiDirectory(data.csv,data.checkedAt,data.fileName):normalizeEquityCsv(data.csv,data.venue,data.checkedAt,data.fileName)),
      receipt:{kind:'import',venue:data.venue,fileName:data.fileName,checkedAt:data.checkedAt}};
  }
  const worker=new Worker(new URL('./catalog.worker.js',import.meta.url),{type:'module'});
  try {
    return await new Promise((resolve,reject)=>{
      worker.onmessage=({data:message})=>{
        if (message.error) reject(Object.assign(new Error(message.error),{status:message.status,retryAfter:message.retryAfter}));
        else resolve(message.result);
      };
      worker.onerror=()=>reject(new Error('Catalogue worker failed; existing database retained'));
      worker.postMessage(data);
    });
  } finally {worker.terminate();}
}
let cooldownUntil=0;
export function updateMaster(data) {
  // Serial commits; failed acquisitions never erase a prior page.
  const job=queue.then(async()=>{
    await loadMaster();
    if (data.kind==='page' && Date.now()<cooldownUntil) throw new Error('Directory rate limited until '+new Date(cooldownUntil).toLocaleTimeString());
    let result;
    try {result=await inWorker(data);}
    catch(error) {
      if (error.status===429) {
        const seconds=Number(error.retryAfter), date=Date.parse(error.retryAfter);
        cooldownUntil=Date.now()+Math.max(60000,Number.isFinite(seconds)&&seconds>0?seconds*1000:0,
          Number.isFinite(date)?date-Date.now():0);
      }
      throw error;
    }
    try {publish(await transaction(result.batch,result.receipt));}
    catch(error) {publish(mergeMaster(snapshot.master,result.batch,result.receipt),'Database write failed; catalogue available in this session only: '+error.message);}
    return result;
  });
  queue=job.catch(()=>{});
  return job;
}
export function clearMaster() {
  const work=queue.then(async()=>{await loadMaster();try{publish(await transaction(null,null,true));}
    catch(error){publish(EMPTY_MASTER,'Could not delete persistent database: '+error.message);}});
  queue=work.catch(()=>{}); return work;
}
