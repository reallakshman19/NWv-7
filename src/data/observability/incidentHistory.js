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
