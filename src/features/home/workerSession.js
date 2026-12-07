import {runCooperatively} from './cooperativeProcessing.js';
import {applyRowDelta} from './workerDelta.js';
import {createComparisonCache} from './incrementalComparisons.js';
// Worker-side lifetime: retain comparisons while the active mode remains
// mounted. Cancel superseded generators between small slices.
export function bindHomeWorker(steps,port=self){
  const cache=createComparisonCache(),rowsByKey=new Map();let active=null;
  port.onmessage=({data})=>{
    if(data?.cancel){if(active?.id===data.cancel)active.controller.abort();return;}
    active?.controller.abort();
    const controller=new AbortController(),id=data.id;
    active={controller,id};
    const before=cache.stats();
    Promise.resolve().then(()=>{
      const rows=data.delta?applyRowDelta(rowsByKey,data.delta):data.rows;
      return runCooperatively(steps(rows,data.preferences,data.now,cache),{signal:controller.signal,budgetMs:12});
    })
      .then(value=>{if(!controller.signal.aborted){const after=cache.stats();port.postMessage({id,value,stats:{hits:after.hits-before.hits,misses:after.misses-before.misses}});}})
      .catch(error=>{if(!controller.signal.aborted)port.postMessage({id,error:String(error?.message||error)});});
  };
}
