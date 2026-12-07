// Pure scheduling policy, shared by production worker and deterministic tests.
// Deferred work never acquires permission because of age or queue pressure.
// One transaction/maintenance unit per grant; IDB itself is not preemptible.
export const WORKER_POLICY=Object.freeze({batchSize:20,queueLimit:500,maintenanceIntervalMs:60000,idleDelayMs:50,grantMs:8});
export const canRunDeferred=workload=>workload?.mode==='idle'&&!workload.hidden&&workload.cpuAvailable!==false;
export function createIdleGrantController({clock=Date.now,grantMs=WORKER_POLICY.grantMs}={}){
  let workload={mode:'startup'},generation=0;
  function update(next){const was=canRunDeferred(workload);workload=next||{mode:'startup'};if(was!==canRunDeferred(workload))generation++;}
  function claim(){return canRunDeferred(workload)?{generation,expiresAt:clock()+grantMs}:null;}
  function valid(grant){return !!grant&&canRunDeferred(workload)&&grant.generation===generation&&clock()<grant.expiresAt;}
  return {update,claim,valid};
}
export function isUrgent(receipt){
  return !!(receipt?.healthPriority===true||receipt?.outcome==='failed'||receipt?.usable===false||receipt?.reasonCodes?.some(code=>['FEED-01','FEED-02','FEED-05','FRESH-01','REC-01','APP-01','APP-02','STORE-01','STORE-02'].includes(code)));
}
export function planWorkerTask({pending=0,workload={},maintenanceDue=false,policy={}}){
  const p={...WORKER_POLICY,...policy};
  if(!canRunDeferred(workload))return {kind:'wait',delay:null};
  if(pending)return {kind:'persist',count:Math.min(pending,p.batchSize),delay:0};
  return maintenanceDue?{kind:'maintenance',delay:0}:{kind:'wait',delay:p.maintenanceIntervalMs};
}
// Preserve important failures preferentially under pressure; never claim
// completeness after an eviction. Input is already canonical and bounded.
export function enqueueJournal(queue,events,now,limit=WORKER_POLICY.queueLimit){
  const dropped=[];
  for(const event of events){
    if(queue.length>=limit){
      const candidate=queue.findIndex(row=>!isUrgent(row.event));
      if(candidate===-1&&!isUrgent(event)){dropped.push(event);continue;}
      dropped.push(queue.splice(candidate===-1?0:candidate,1)[0].event);
    }
    queue.push({event,queuedAt:now});
  }
  return dropped;
}

// Bound urgent projection bursts without delaying journal receipt acceptance.
export const PROJECTION_INTERVAL_MS = 2000;
export const URGENT_PROJECTION_INTERVAL_MS = 250;
export function projectionDelay(now,lastSentAt,urgent=false) {
  return Math.max(0,(urgent?URGENT_PROJECTION_INTERVAL_MS:PROJECTION_INTERVAL_MS)-(now-lastSentAt));
}
