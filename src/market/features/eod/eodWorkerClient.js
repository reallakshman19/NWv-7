// Keep the loaded local-data worker alive across operations so a transport
// interruption does not require fetching a new worker module. Serialize requests
// so progress and final receipts always belong to the current operation.
let worker=null,tail=Promise.resolve();
function activeWorker(){
  if(!worker)worker=new Worker(new URL('./eod.worker.js',import.meta.url),{type:'module'});
  return worker;
}
export function eodWorkerRequest(data,onProgress){
  const run=()=>new Promise((resolve,reject)=>{
    const instance=activeWorker();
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
  const result=tail.then(run,run);tail=result.catch(()=>{});return result;
}
