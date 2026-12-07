import {SNAPSHOT_SLOTS} from '../insight/src/types/index.ts';
// No worker is allocated until a real snapshot pipeline is requested.
// Each run has isolated slot ownership; no stale cache from another authority.
export async function runSnapshotInsightWorker(rawFetcher,cfg,previousClusterSizes,observe,includeDetails=false){
  const worker=new Worker(new URL('./insightSnapshotPipeline.worker.js',import.meta.url),{type:'module'});
  try{
    const slots=Object.fromEntries(await Promise.all(SNAPSHOT_SLOTS.map(async slot=>{
      try{return [slot,await rawFetcher(slot)];}catch{return [slot,[]];}
    })));
    return await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Insight worker did not respond')),60000);
      const finish=(fn,value)=>{clearTimeout(timer);fn(value);};
      worker.onmessage=({data})=>{
        if(data?.type==='progress'){try{observe?.(data.event);}catch{/* advisory */}}
        else if(data?.type==='result')finish(resolve,data.result);
        else if(data?.type==='error')finish(reject,new Error(data.message));
      };
      worker.onerror=event=>finish(reject,new Error(event.message||'Insight worker unavailable'));
      worker.onmessageerror=()=>finish(reject,new Error('Insight worker message could not be decoded'));
      try{worker.postMessage({type:'run',slots,cfg,previousClusterSizes,includeDetails});}catch(error){finish(reject,error);}
    });
  }finally{worker.terminate();}
}
