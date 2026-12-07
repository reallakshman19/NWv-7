import {runCooperatively} from './cooperativeProcessing.js';
import {createRowDelta} from './workerDelta.js';
import {createComparisonCache} from './incrementalComparisons.js';
// One session per mounted mode. Worker failure is advisory; the same algorithm
// runs locally and its own comparison cache survives subsequent refreshes.
export function createProcessingSession(makeWorker,steps){
  let worker=null,deniedUntil=0,current=null,disposed=false,sent=new Map();
  const localCache=createComparisonCache();
  const stopWorker=()=>{worker?.terminate();worker=null;sent=new Map();};
  function run(input,{signal,onFallback=()=>{},timeoutMs=12000}={}){
    current?.abort();
    return new Promise((resolve,reject)=>{
      let done=false,timer=null,local=false;const controller=new AbortController();
      const clear=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);if(current?.abort===abort)current=null;};
      const finish=(fn,value)=>{if(done)return;done=true;clear();fn(value);};
      const abort=()=>{controller.abort();if(!local&&worker){try{worker.postMessage({cancel:input.id});}catch{stopWorker();}}finish(reject,new DOMException('Processing cancelled','AbortError'));};
      const recover=()=>{if(done||local)return;local=true;clearTimeout(timer);stopWorker();deniedUntil=Date.now()+5*60000;
        try{onFallback();}catch{/* advisory callback cannot interrupt processing */}const before=localCache.stats();
        try{runCooperatively(steps(input.rows,input.preferences,input.now,localCache),{signal:controller.signal}).then(value=>{const after=localCache.stats();finish(resolve,{value,stats:{hits:after.hits-before.hits,misses:after.misses-before.misses},fallback:true});},error=>finish(reject,error));}
        catch(error){finish(reject,error);}
      };
      current={abort};
      if(disposed||signal?.aborted){abort();return;}
      signal?.addEventListener('abort',abort,{once:true});
      if(Date.now()<deniedUntil){const retryAt=deniedUntil;recover();deniedUntil=retryAt;return;}
      try{
        worker??=makeWorker();
        worker.onmessage=({data})=>{if(done||local||data?.id!==input.id)return;if(data.error||!Object.hasOwn(data,'value'))recover();else finish(resolve,{value:data.value,stats:data.stats||{},fallback:false});};
        const owned=worker;
        const failed=()=>{
          if(worker!==owned)return;
          if(!done&&!local){recover();return;}
          // A worker can fail after publishing a result. Its incremental row
          // map is no longer authoritative; the next run must send full input.
          stopWorker();
        };
        worker.onerror=failed;worker.onmessageerror=failed;
        const {next,delta}=createRowDelta(sent,input.rows);
        timer=setTimeout(recover,timeoutMs);worker.postMessage({id:input.id,preferences:input.preferences,now:input.now,delta});sent=next;
      }catch{recover();}
    });
  }
  return {run,dispose(){disposed=true;current?.abort();stopWorker();}};
}
