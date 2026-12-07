// Only a terminal receipt actually admitted by the lifecycle reducer may
// contribute incident chronology. Matching a timestamp/sequence alone is
// insufficient across sessions, duplicate receipts or stale producer results.
export function incidentTransition(before,after,event,operationKey){
 const current=after?.incident,prior=before?.incident;
 if(!current||!(after.lastResultVersion>(before?.lastResultVersion||0)))return null;
 if(after.lastSessionId!==(event.sessionId??null)||after.lastSequence!==(event.sequence??null)||after.lastResultAt!==event.observedAt)return null;
 if(current.state!=='active'&&!(prior?.state==='active'&&current.state==='recovered'))return null;
 return {incidentId:current.id,eventId:event.eventId,operationKey,observedAt:event.observedAt,state:current.state,transition:prior?.id!==current.id?'detected':prior?.state!==current.state?'recovered':'observed',...(current.previousIncidentId?{previousIncidentId:current.previousIncidentId,lineageId:current.lineageId}:{})};
}
// Bounded live-derived summaries. These are not a replacement for retained
// receipt history, and do not invent recovery for retired/evicted operations.
export function createIncidentHistory(limit=96){
 const closed=new Map();let evicted=0;
 function record(row,disposition,at){
   if(!row?.incident?.id)return;
   const id=row.incident.id,existing=closed.get(id);
   if(existing?.disposition==='recovered'&&disposition!=='recovered')return;
   closed.delete(id);closed.set(id,{...row,key:row.key+'|'+id,operationKey:row.key,activity:false,historical:true,disposition,closedAt:at});
   while(closed.size>limit){closed.delete(closed.keys().next().value);evicted++;}
 }
 function summary(){return {rows:[...closed.values()].reverse(),evicted,limit};}
 return {record,summary};
}
