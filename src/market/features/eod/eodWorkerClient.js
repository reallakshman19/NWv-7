// Keep the loaded local-data worker alive across operations so a transport
// interruption does not require fetching a new worker module. Serialize requests
// so progress and final receipts always belong to the current operation.
import {ARCHIVE_CHANGE_KEY,WORKSPACE_ROOT_KEY,markWorkspaceWrite,withWorkspaceLock,workspaceGeneration} from '../../contracts/marketWorkspaceState.js';

let worker=null,workerGeneration=null,tail=Promise.resolve();
let revision=0,channel;
const listeners=new Set(),signal=ARCHIVE_CHANGE_KEY;
const writes=new Set(['ingest','delete','resolve-revision','amfi-ingest','amfi-delete','amfi-forget-original']);
function notify(){revision++;for(const listener of listeners)listener();}
function connect(){
  if(channel!==undefined||typeof window==='undefined')return;
  channel=typeof window.BroadcastChannel==='function'?new window.BroadcastChannel(signal):null;
  if(channel)channel.onmessage=notify;
  window.addEventListener('storage',event=>{
    if(!channel&&event.key===signal)notify();
    if(event.key===WORKSPACE_ROOT_KEY){
      try{if(JSON.parse(event.oldValue)?.archiveGeneration!==JSON.parse(event.newValue)?.archiveGeneration)notify();}
      catch{notify();}
    }
  });
}
export const getSourceArchiveRevision=()=>revision;
export function subscribeSourceArchive(listener){
  connect();listeners.add(listener);return ()=>listeners.delete(listener);
}
export function publishArchiveChange(){
  connect();notify();
  if(channel)channel.postMessage(null);
  else if(typeof window!=='undefined')try{window.localStorage.setItem(signal,String(Date.now())+':'+Math.random());}catch{/* local storage unavailable */}
}
function createWorker(){return new Worker(new URL('./eod.worker.js',import.meta.url),{type:'module'});}
function activeWorker(generation){
  if(worker&&workerGeneration!==generation){worker.terminate();worker=null;}
  if(!worker){worker=createWorker();workerGeneration=generation;}
  return worker;
}
function workerMessage(instance,data,onProgress){
  return new Promise((resolve,reject)=>{
    const fail=message=>{clearTimeout(timer);instance.terminate();if(worker===instance)worker=null;reject(new Error(message));};
    const timer=setTimeout(()=>fail('Local worker timed out. Reopen session list to see any fully committed reports.'),180000);
    instance.onmessage=({data:reply})=>{
      if(reply.progress){onProgress?.(reply.progress,reply.total);return;}
      clearTimeout(timer);instance.onmessage=null;instance.onerror=null;
      reply.ok?resolve(reply.result):reject(new Error(reply.error));
    };
    instance.onerror=()=>fail('Local report worker failed');
    instance.postMessage(data);
  });
}
export async function eodWorkerRequest(data,onProgress){
  const originalGeneration=workspaceGeneration();
  const write=writes.has(data.kind);
  const enqueue=()=>{
    const run=async()=>{
      const generation=workspaceGeneration();
      if(write&&generation!==originalGeneration)throw new Error('Workspace was restored in another tab. Review the current receipts and retry.');
      if(write)markWorkspaceWrite();
      try{
        const result=await workerMessage(activeWorker(generation),{...data,generation},onProgress);
        if(workspaceGeneration()!==generation)throw new Error('Workspace changed while the local source request was running');
        return result;
      }finally{if(write)publishArchiveChange();}
    };
    const queued=tail.then(run,run);tail=queued.catch(()=>{});return queued;
  };
  // Acquire before queueing so a backup that holds the lock can take its own snapshot.
  return write&&globalThis.navigator?.locks?.request?withWorkspaceLock(enqueue):enqueue();
}

export async function workspaceArchiveRequest(data){
  const instance=createWorker();
  try{return await workerMessage(instance,data);}
  finally{instance.terminate();}
}

export async function openExchangeReports(files,venue,onProgress,manifest=null){
  if(!['NSE','BSE'].includes(venue))throw new Error('Select NSE or BSE');
  if(files.length>60||files.reduce((size,file)=>size+file.size,0)>80*1024*1024)throw new Error('Limit: 60 reports / 80 MiB');
  return eodWorkerRequest({kind:'ingest',venue,files,manifest},onProgress);
}
