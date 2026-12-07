import {SNAPSHOT_SLOTS} from '../insight/src/types/index.ts';
// One worker per snapshot computation; cancellation owns its lifetime.
export async function runSnapshotInsightWorker(rawFetcher,cfg,previousClusterSizes,observe,detailRowLimit=0,signal){
  signal?.throwIfAborted();
  const slots=Object.fromEntries(await Promise.all(SNAPSHOT_SLOTS.map(async slot=>{
    try{return [slot,await rawFetcher(slot)];}catch{return [slot,[]];}
  })));
  signal?.throwIfAborted();
  const worker=new Worker(new URL('./insightSnapshotPipeline.worker.js',import.meta.url),{type:'module'});
  try{
    return await new Promise((resolve,reject)=>{
      let settled=false;
      const finish=(fn,value)=>{
        if(settled)return;settled=true;clearTimeout(timer);
        signal?.removeEventListener('abort',cancel);fn(value);
      };
      const cancel=()=>finish(reject,signal.reason||new DOMException('Insight superseded','AbortError'));
      const timer=setTimeout(()=>finish(reject,new Error('Insight worker did not respond')),60000);
      signal?.addEventListener('abort',cancel,{once:true});
      if(signal?.aborted){cancel();return;}
      worker.onmessage=({data})=>{
        if(settled)return;
        if(data?.type==='selection-ready'){
          try{
            const limit=typeof detailRowLimit==='function'?detailRowLimit():detailRowLimit;
            worker.postMessage({type:'selection-limit',limit});
          }catch(error){finish(reject,error);}
        }else if(data?.type==='progress'){try{observe?.(data.event);}catch{/* advisory */}}
        else if(data?.type==='result')finish(resolve,data.result);
        else if(data?.type==='error')finish(reject,new Error(data.message));
      };
      worker.onerror=event=>finish(reject,new Error(event.message||'Insight worker unavailable'));
      worker.onmessageerror=()=>finish(reject,new Error('Insight worker message could not be decoded'));
      try{worker.postMessage({type:'run',slots,cfg,previousClusterSizes});}catch(error){finish(reject,error);}
    });
  }finally{worker.terminate();}
}
