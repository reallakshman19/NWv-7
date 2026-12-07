import {projectOperation,assembleProjection} from './projection.js';
// Consistent snapshot of immutable lifecycle rows. Cache keyed by the actual
// row identity, not the latest operation id alone. Clock freshness is bounded.
export function createProjectionCache({clock=Date.now,freshnessMs=60000,monotonic=()=>performance.now()}={}){
 const cache=new Map();
 function createJob(states,force=false){
   const now=clock(),source=[...states],operations=[];let cursor=0;
   function step(max=16,budgetMs=5){
     const start=monotonic(),end=Math.min(source.length,cursor+Math.max(1,max));
     while(cursor<end){
       const [key,row]=source[cursor++];let old=cache.get(key);
       if(force||!old||old.row!==row||now-old.at>=freshnessMs){old={row,at:now,value:projectOperation(row,now)};cache.set(key,old);}
       operations.push(old.value);
       if(monotonic()-start>=budgetMs)break;
     }
     return cursor>=source.length;
   }
   function result(){
     if(cursor<source.length)throw Error('PROJECTION_INCOMPLETE');
     for(const key of cache.keys())if(!states.has(key))cache.delete(key);
     return assembleProjection(operations,now);
   }
   return {step,result};
 }
 function project(states,force=false){const job=createJob(states,force);while(!job.step(256,Infinity)){/* bounded urgent projection */}return job.result();}
 return {project,createJob,clear:()=>cache.clear()};
}
