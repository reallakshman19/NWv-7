// Capture transitions invalidate current evidence only. Already queued receipts
// remain historical and may persist, but cannot re-establish current health.
// One global cutoff plus bounded registered-module cutoffs, not per-event state.
export function createCaptureBoundary(){
 let globalCutoff=0,revision=0;const modules=new Map();
 function reset({moduleId=null,cutoff=0,revision:next}){
  if(!Number.isSafeInteger(cutoff)||cutoff<0||!Number.isSafeInteger(next)||next<=revision)return false;
  revision=next;
  if(moduleId){modules.set(moduleId,cutoff);}else{globalCutoff=cutoff;modules.clear();}
  return true;
 }
 function accepts(event){return Number.isSafeInteger(event.sequence)&&event.sequence>Math.max(globalCutoff,modules.get(event.moduleId)||0);}
 return {reset,accepts,get revision(){return revision;}};
}
