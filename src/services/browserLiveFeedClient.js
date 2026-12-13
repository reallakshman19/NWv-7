// A single Sections authority load owns this worker; terminate cancels all
// outstanding network and parsing on timeout. No main-thread parsing fallback.
export function loadStreamingSections(endpoint,budgetMs,targets=null,signal){
 if(signal?.aborted)return Promise.reject(signal.reason);
 if(typeof Worker!=='function')return Promise.reject(Error('streaming_worker_unavailable'));
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./browserLiveFeed.worker.js',import.meta.url),{type:'module'});
  let settled=false;
  const settle=(fn,v)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);worker.terminate();fn(v);};
  const timer=setTimeout(()=>settle(reject,Error('streaming_relay_timeout')),budgetMs);
  const abort=()=>settle(reject,signal.reason);
  signal?.addEventListener('abort',abort,{once:true});
  worker.onmessage=({data})=>data?.value?settle(resolve,data.value):settle(reject,Error(data?.error||'streaming_relay_failed'));
  worker.onerror=()=>settle(reject,Error('streaming_worker_failed'));
  worker.onmessageerror=()=>settle(reject,Error('streaming_worker_message_failed'));
  try{worker.postMessage({endpoint,targets});}catch(error){settle(reject,error);}
 });
}
