import {isRosterTracked} from './scopeRoster.js';
import {projectLifecycle} from './lifecycle.js';
// Worker-local membership affects only the current-state registry. The
// journal retains every accepted receipt, including delayed retired work.
export const RETIRED_PREVIEW_LIMIT=32;
export function createWorkerRoster(clock=Date.now){
 let roster={},retiredCount=0,evicted=0;const preview=new Map();
 function allows(row,at){
  const active=roster[row.moduleId];
  if(!active||!isRosterTracked(row))return true;
  return active.ids.includes(row.scopeId)&&at>=(active.cutoffs[row.scopeId]||0);
 }
 function accepts(event){return allows(event,event.startedAt??event.observedAt??0);}
 function update(next,states,onRetire=()=>{}){
  roster=next||{};
  let removed=0;
  for(const [key,row] of states){
   const at=row.state.lastResultStartedAt??row.state.lastResultAt??row.state.lastAttemptAt??0;
   if(allows(row,at))continue;
   const {state,policy,...identity}=row;
   const now=clock();
   const snapshot={...identity,...projectLifecycle(state,row.moduleId,now,policy),activity:false,retiredAt:now,historical:true};
   const retirementId=key+'|retirement-'+(++retiredCount);
   preview.set(retirementId,{...snapshot,key:retirementId,operationKey:key});onRetire(snapshot);
   if(preview.size>RETIRED_PREVIEW_LIMIT){preview.delete(preview.keys().next().value);evicted++;}
   states.delete(key);removed++;
  }
  return removed;
 }
 return {accepts,update,summary:()=>({retiredCount,evicted,recent:[...preview.values()].reverse(),limit:RETIRED_PREVIEW_LIMIT})};
}
