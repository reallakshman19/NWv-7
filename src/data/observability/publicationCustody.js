// Volatile, target-specific immutable pending batches. No credential or
// browser persistence. Eviction is explicitly counted as uncertain custody.
export function createPublicationCustody({limit=4}={}){
 const batches=new Map();let evicted=0,uncertainEvicted=0;
 function get(target){return batches.get(target)||null;}
 function put(target,batch){
   if(!batches.has(target)&&batches.size>=limit){
     // A not-yet-written batch can be rebuilt from retained observations.
     // Prefer preserving the exact bytes of an uncertain remote commit.
     const rebuildable=[...batches].find(([,value])=>!value.writeAttempted);
     const key=rebuildable?rebuildable[0]:batches.keys().next().value;
     const old=batches.get(key);batches.delete(key);evicted++;if(old.writeAttempted)uncertainEvicted++;
   }
   batches.set(target,batch);return batch;
 }
 function acknowledge(target,batch){if(batches.get(target)===batch)batches.delete(target);}
 function status(target){const pending=get(target);return {pendingBatches:batches.size,pendingCount:pending?.events.length||0,uncertainBatches:[...batches.values()].filter(b=>b.writeAttempted).length,otherTargetBatches:batches.size-(pending?1:0),custodyEvictions:evicted,uncertainEvictions:uncertainEvicted};}
 return {get,put,acknowledge,status};
}
