// Pure scheduling policy, shared by production worker and deterministic tests.
// A slice limits cooperative work, not OS CPU or noninterruptible IDB/crypto.
export const WORKER_POLICY=Object.freeze({batchSize:100,busyBatchSize:20,queueLimit:500,maxDeferralMs:30000,maintenanceIntervalMs:60000,busyDelayMs:1000,idleDelayMs:0,hiddenDelayMs:2000});
export function isUrgent(receipt){
  return receipt?.outcome==='failed'||receipt?.usable===false||receipt?.reasonCodes?.some(code=>['FEED-01','FEED-02','FEED-05','FRESH-01','REC-01','APP-01','APP-02','STORE-01','STORE-02'].includes(code));
}
export function planWorkerTask({now,oldestAt=null,pending=0,workload={},maintenanceDue=false,policy={}}){
  const p={...WORKER_POLICY,...policy};
  const idle=workload.mode==='idle'&&!workload.hidden;
  const overdue=oldestAt!==null&&now-oldestAt>=p.maxDeferralMs;
  if(pending){
    if(idle)return {kind:'persist',count:Math.min(pending,p.batchSize),delay:0};
    if(overdue||pending>=p.queueLimit-p.batchSize)return {kind:'persist',count:Math.min(pending,p.busyBatchSize),delay:0};
    return {kind:'wait',delay:Math.max(1,Math.min(workload.hidden?p.hiddenDelayMs:p.busyDelayMs,oldestAt===null?p.maxDeferralMs:p.maxDeferralMs-(now-oldestAt)))};
  }
  return idle&&maintenanceDue?{kind:'maintenance',delay:0}:{kind:'wait',delay:p.maintenanceIntervalMs};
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
