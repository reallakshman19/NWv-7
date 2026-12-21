export function runHistoryWorker(data){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./research.worker.js',import.meta.url),{type:'module'});
    const timer=setTimeout(()=>{worker.terminate();reject(new Error('Research worker timed out'));},30000);
    const finish=()=>{clearTimeout(timer);worker.terminate();};
    worker.onmessage=({data:reply})=>{finish();reply.ok?resolve(reply.result):reject(new Error(reply.error));};
    worker.onerror=()=>{finish();reject(new Error('Research worker failed'));};
    worker.postMessage(data);
  });
}
