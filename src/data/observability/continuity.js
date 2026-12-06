// Bounded derived checkpoint. It is not a second audit journal or a proof of
// integrity. Only persisted terminal receipts advance it, atomically with
// journal segments. Prior observations remain historical until reobserved.
import {applyReceipt,operationKey} from './projection.js';
const MAX_ROWS=256, MAX_AGE=90*86400000;
const terminal=new Set(['success','empty','partial','failed','unknown']);
export function eligibleForContinuity(e){
 return !!e&&terminal.has(e.outcome)&&!String(e.scopeId).startsWith('custom-')&&
 !['cache-read','join-acquisition','journal-delivery','audit-detail','audit-detail-limit'].includes(e.operation);
}
export function checkpointRows(previous,events,now=Date.now(),observe=null){
 const states=new Map();
 for(const row of Array.isArray(previous)?previous.slice(0,MAX_ROWS):[]){
  if(row?.key&&row.state?.lastResultAt>=now-MAX_AGE)states.set(row.key,{...row,state:{...row.state,activeSpans:[],activeSpanStarts:{}}});
 }
 for(const e of events){
  if(!eligibleForContinuity(e))continue;
  const key=operationKey(e);
  if(!states.has(key)&&states.size>=MAX_ROWS){
   // Prefer preserving unresolved incidents; evict oldest recovered/unknown.
   const candidate=[...states.values()].filter(row=>row.state.incident?.state!=='active').sort((a,b)=>a.state.lastResultAt-b.state.lastResultAt)[0];
   if(!candidate)continue;
   states.delete(candidate.key);
  }
  const prior=states.get(key)?.state?.incident;
  applyReceipt(states,e);
  const current=states.get(key)?.state?.incident;
  if(current&&observe&&states.get(key)?.state?.lastResultAt===e.observedAt&&states.get(key)?.state?.lastSequence===e.sequence&&prior!==current)observe({incidentId:current.id,eventId:e.eventId,operationKey:key,observedAt:e.observedAt,state:current.state,transition:prior?.id!==current.id?'detected':prior?.state!==current.state?'recovered':current.state==='active'?'observed':'historical'});
 }
 return [...states.values()].map(row=>({...row,state:{...row.state,activeSpans:[],activeSpanStarts:{}}}));
}
export function mergeHistoricalCheckpoint(states,rows,recent,overflow=false){
 if(overflow)return false;
 const liveKeys=new Set(recent.filter(eligibleForContinuity).map(operationKey));
 const restored=new Map();
 for(const row of rows||[]){
  if(!liveKeys.has(row.key))continue;
  restored.set(row.key,{...row,state:{...row.state,activeSpans:[],activeSpanStarts:{}}});
 }
 for(const e of recent)applyReceipt(restored,e);
 for(const [key,row] of restored)if(liveKeys.has(key)&&states.has(key)){
   // Preserve currently open spans from the live fast path, not the checkpoint.
   states.set(key,{...row,state:{...row.state,activeSpans:states.get(key).state.activeSpans,activeSpanStarts:states.get(key).state.activeSpanStarts}});
 }
 return true;
}
export function historicalIncidents(rows){
 return (rows||[]).filter(row=>row.state?.incident).map(row=>({key:row.key,moduleId:row.moduleId,operation:row.operation,scopeId:row.scopeId,providerId:row.providerId,incident:row.state.incident,lastObservedAt:row.state.lastResultAt,historical:true}));
}
