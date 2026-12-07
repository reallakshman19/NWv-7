// Bounded ordered mailbox. A separate routine index avoids scanning the
// complete queue on each overload; both maps contain the same entry references.
export function createMemoryMailbox({capacity,isUrgent}){
 if(!Number.isSafeInteger(capacity)||capacity<1)throw Error('Invalid mailbox capacity');
 const rows=new Map(),routine=new Map();let next=0,urgentCount=0;
 function remove(key){
   const entry=rows.get(key);if(!entry)return undefined;
   rows.delete(key);if(entry.urgent)urgentCount--;else routine.delete(key);
   return entry.event;
 }
 function push(event){
   const urgent=!!isUrgent(event);let dropped;
   if(rows.size===capacity){
     const candidate=routine.keys().next();
     if(candidate.done&&!urgent)return event;
     dropped=remove(candidate.done?rows.keys().next().value:candidate.value);
   }
   const key=++next,entry={event,urgent};rows.set(key,entry);
   if(urgent)urgentCount++;else routine.set(key,entry);
   return dropped;
 }
 function take(limit){
   const out=[];while(rows.size&&out.length<limit)out.push(remove(rows.keys().next().value));
   return out;
 }
 function clear(){rows.clear();routine.clear();urgentCount=0;next=0;}
 return {push,take,clear,get length(){return rows.size;},get hasUrgent(){return urgentCount>0;}};
}
