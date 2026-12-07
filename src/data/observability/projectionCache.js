import {projectOperation,assembleProjection} from './projection.js';
import {resolvePolicy} from './policies.js';
// Cache immutable lifecycle rows until an actual time-dependent transition.
// Dynamic market calendar logic remains authoritative and is reevaluated.
// Age is refreshed without re-running the reducer or policy projection.
export function nextProjectionBoundary(row,now){
 const s=row.state,p=resolvePolicy(row.moduleId,row.policy),deadlines=[];
 const add=t=>{if(Number.isFinite(t)&&t>now)deadlines.push(t);};
 const producer=s.lastProducerAt;
 if(Number.isFinite(producer)&&producer>0){
   add(producer-300000);
   if(p.staleAfterMs!==null)add(producer+p.staleAfterMs);
   if(p.expiredAfterMs!==null)add(producer+p.expiredAfterMs);
 }
 if(Number.isFinite(s.nextExpectedAt))add(s.nextExpectedAt+p.graceMs+1);
 if(Number.isFinite(s.firstFailureAt)&&s.consecutiveFailures>=p.failureThreshold)add(s.firstFailureAt+p.prolongedOutageAfterMs);
 for(const id of s.activeSpans||[])if(s.activeSpanStarts?.[id])add(s.activeSpanStarts[id]+120000);
 if(s.marketClockPolicy)return now; // market-specific clocks must not be cached across time
 return deadlines.length?Math.min(...deadlines):Infinity;
}
export function createProjectionCache({clock=Date.now,monotonic=()=>performance.now()}={}){
 const cache=new Map();const metrics={evaluations:0,reused:0,assemblies:0};
 function createJob(states,force=false){
   const now=clock(),source=[...states],operations=[];let cursor=0;
   function step(max=16,budgetMs=5,shouldYield=()=>false){
     const start=monotonic(),end=Math.min(source.length,cursor+Math.max(1,max));
     while(cursor<end){
       if(shouldYield())break;
       const [key,row]=source[cursor++];let old=cache.get(key);
       if(force||!old||old.row!==row||now<old.at||now>=old.nextAt&&now!==old.at){
         old={row,at:now,nextAt:nextProjectionBoundary(row,now),value:projectOperation(row,now)};cache.set(key,old);metrics.evaluations++;
       }else metrics.reused++;
       const age=old.value.ageMs===null?null:Math.max(0,now-row.state.lastProducerAt);
       operations.push(age===old.value.ageMs?old.value:{...old.value,ageMs:age});
       if(monotonic()-start>=budgetMs)break;
     }
     return cursor>=source.length;
   }
   function result(){
     if(cursor<source.length)throw Error('PROJECTION_INCOMPLETE');
     for(const key of cache.keys())if(!states.has(key))cache.delete(key);
     metrics.assemblies++;return assembleProjection(operations,now);
   }
   return {step,result};
 }
 function project(states,force=false){const job=createJob(states,force);while(!job.step(256,Infinity)){/* bounded urgent projection */}return job.result();}
 function nextDeadline(states,now=clock()){
   let next=Infinity;
   for(const row of states.values()){
     const boundary=nextProjectionBoundary(row,now);
     // Market calendar projection remains on a conservative minute cadence.
     next=Math.min(next,boundary===now?now+60000:boundary);
   }
   return next;
 }
 return {project,createJob,nextDeadline,metrics:()=>({...metrics}),clear:()=>cache.clear()};
}
