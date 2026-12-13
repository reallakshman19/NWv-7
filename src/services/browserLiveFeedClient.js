// A single Sections authority load owns this worker; terminate cancels all
// outstanding network and parsing on timeout. No main-thread parsing fallback.
export function loadStreamingSections(endpoint,budgetMs){
 if(typeof Worker!=='function')return Promise.reject(Error('streaming_worker_unavailable'));
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./browserLiveFeed.worker.js',import.meta.url),{type:'module'});
  const settle=(fn,v)=>{clearTimeout(timer);worker.terminate();fn(v);};
  const timer=setTimeout(()=>settle(reject,Error('streaming_relay_timeout')),budgetMs);
  worker.onmessage=({data})=>data?.value?settle(resolve,data.value):settle(reject,Error(data?.error||'streaming_relay_failed'));
  worker.onerror=()=>settle(reject,Error('streaming_worker_failed'));
  worker.postMessage({endpoint});
 });
}
