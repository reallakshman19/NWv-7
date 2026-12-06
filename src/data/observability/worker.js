import {openJournal,appendSegment,pruneJournal,readHistoryPage,readIncidentCheckpointSnapshot} from './journal.js';
import {applyReceipt,getProjection} from './projection.js';
import {mergeHistoricalCheckpoint,historicalIncidents} from './continuity.js';
import {enqueueJournal,planWorkerTask,WORKER_POLICY,isUrgent,projectionDelay} from './workerScheduler.js';
import {backfillHistoryIndex} from './historyIndex.js';
import {pruneAggregates} from './historyAggregates.js';
import {compactRetentionAnchors} from './retentionPrefix.js';
import {compactExpiredSessions,splitSessionRuns} from './sessionRetention.js';
import {createHistoryRequests} from './historyRequests.js';
import {createWorkerMeasurements} from './workerMeasurements.js';
import {createCaptureBoundary} from './captureBoundary.js';
import {createWorkerRoster} from './workerRoster.js';
const workerRoster=createWorkerRoster();
const captureBoundary=createCaptureBoundary();
const measurements=createWorkerMeasurements();
let dbPromise=null,lastMaintenance=Date.now(),workload={mode:'startup'},timer=null,timerAt=0,running=false;
const states=new Map(),queue=[];
let historyState='pending',priorRows=[],recent=[],continuityOverflow=false,projectionOverflow=0;
let checkpointAt=null,checkpointReadAt=null,checkpointRefresh=null;
const projection=()=>({...getProjection(states),captureRevision:captureBoundary.revision,projectionOverflow,scopeRetirement:workerRoster.summary(),continuity:{state:historyState,overflow:continuityOverflow,checkpointAt,checkpointReadAt},historicalIncidents:historicalIncidents(priorRows)});
async function hydrateContinuity(db){
 if(historyState!=='pending')return;
 try{
   const value=await readIncidentCheckpointSnapshot(db);priorRows=value.rows;checkpointAt=value.updatedAt;checkpointReadAt=Date.now();
   const merged=mergeHistoricalCheckpoint(states,priorRows,recent,continuityOverflow);
   historyState=merged?'restored':'partial';
 }catch{historyState='unavailable';}
 finally{recent=[];publishProjection();}
}
// Explicit inspection or idle maintenance refreshes shared committed history.
// Never feed a different tab's observations into this tab's live projection.
async function refreshSharedCheckpoint(){
 if(historyState==='pending'||checkpointRefresh)return checkpointRefresh;
 checkpointRefresh=(async()=>{try{const value=await readIncidentCheckpointSnapshot(await database());priorRows=value.rows;checkpointAt=value.updatedAt;checkpointReadAt=Date.now();publishProjection();}catch{/* retain last known historical snapshot */}finally{checkpointRefresh=null;}})();
 return checkpointRefresh;
}
const clock=()=>Date.now();
const send=data=>self.postMessage(data);
function database(){if(!dbPromise)dbPromise=openJournal().catch(error=>{dbPromise=null;throw error;});return dbPromise;}
const handleHistory=createHistoryRequests({database,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,workload.mode==='idle'&&!workload.hidden?0:50))});
function result(events,persisted){
 if(events.length)send({type:'persist-result',sequences:events.map(e=>e.sequence),persisted,pending:queue.length});
}
function schedule(delay=0){
 const at=clock()+delay;
 if(timer!==null&&timerAt<=at)return;
 if(timer!==null)clearTimeout(timer);
 timerAt=at;timer=setTimeout(()=>{timer=null;timerAt=0;void pump();},delay);
}
function plan(){
 return planWorkerTask({now:clock(),oldestAt:queue[0]?.queuedAt??null,pending:queue.length,workload,
  maintenanceDue:clock()-lastMaintenance>=WORKER_POLICY.maintenanceIntervalMs});
}
async function pump(){
 if(running)return;
 const task=plan();
 if(task.kind==='wait'){if(queue.length||(workload.mode==='idle'&&!workload.hidden))schedule(task.delay);return;}
 running=true;
 try{
   // Restore only in the deferred persistence/maintenance path; never delay
   // urgent receipt acceptance or publish historical successes as live health.
   if(historyState==='pending'){
     try{await hydrateContinuity(await database());}catch{historyState='unavailable';recent=[];}
   }
   // Workload may change while awaiting database opening or hydration.
   // Recheck before starting deferred maintenance or a large write.
   const currentTask=plan();
   if(currentTask.kind==='wait')return;
   if(currentTask.kind==='maintenance'){
     // Cross-tab maintenance only when an idle worker can obtain the lock.
     const measuredAt=measurements.time();
     const prune=async()=>{const db=await database();if(workload.mode!=='idle'||workload.hidden)return;await pruneJournal(db,clock(),{maxSegments:10});if(workload.mode==='idle'&&!workload.hidden)await backfillHistoryIndex(db,10);if(workload.mode==='idle'&&!workload.hidden)await pruneAggregates(db,clock(),50);if(workload.mode==='idle'&&!workload.hidden)await compactRetentionAnchors(db,20);if(workload.mode==='idle'&&!workload.hidden)await compactExpiredSessions(db,20);};
     if(globalThis.navigator?.locks?.request){
       await navigator.locks.request('nw-observability-maintenance',{ifAvailable:true},lock=>lock?prune():undefined);
     }else await prune();
     lastMaintenance=clock();if(workload.mode==='idle'&&!workload.hidden)await refreshSharedCheckpoint();measurements.record('maintenance',measuredAt);
   }else{
     const entries=queue.splice(0,currentTask.count),events=entries.map(e=>e.event),age=clock()-(entries[0]?.queuedAt??clock());
     for(const group of splitSessionRuns(events)){
     const measuredAt=measurements.time();let persisted=false;
     try{await appendSegment(await database(),group);persisted=true;result(group,true);}
     catch{
       // Retry cleanup only if idle. Busy app must not pay for an unbounded
       // cleanup on quota failure; report missing history rather than block.
       if(workload.mode==='idle'&&!workload.hidden){
         try{const db=await database();await pruneJournal(db,clock(),{targetBytes:25*1024*1024,maxSegments:10});await appendSegment(db,group);persisted=true;result(group,true);}
         catch{result(group,false);}
       }else result(group,false);
     }finally{measurements.record('persist',measuredAt,group.length,{ok:persisted,age});}
     }
   }
 }catch{lastMaintenance=clock();}
 finally{
   running=false;
   // Always yield to worker message events (urgent observations/workload).
   const next=plan();
   if(queue.length||(workload.mode==='idle'&&!workload.hidden))schedule(next.kind==='wait'?next.delay:workload.mode==='idle'&&!workload.hidden?0:50);
 }
}
let historyBusy=false,projectionTimer=null,projectionDueAt=0,lastProjectionAt=0,freshnessTimer=null;
function armFreshness(){
 if(freshnessTimer!==null)clearTimeout(freshnessTimer);
 if(!states.size||workload.hidden)return;
 freshnessTimer=setTimeout(()=>{freshnessTimer=null;publishProjection();armFreshness();},60000);
}
function publishProjection(urgent=false,force=false){
 const emit=()=>{projectionTimer=null;projectionDueAt=0;lastProjectionAt=clock();const at=measurements.time();send({type:'projection',projection:projection()});measurements.record('projection',at);};
 if(force){if(projectionTimer!==null)clearTimeout(projectionTimer);emit();return;}
 const now=clock(),delay=projectionDelay(now,lastProjectionAt,urgent),due=now+delay;
 if(projectionTimer!==null&&projectionDueAt<=due)return;
 if(projectionTimer!==null)clearTimeout(projectionTimer);
 projectionDueAt=due;
 projectionTimer=setTimeout(emit,delay);
}
self.onmessage=({data})=>{
 if(data?.type==='workload'){const wasHidden=workload.hidden;workload=data.workload||workload;schedule();if(wasHidden!==workload.hidden){armFreshness();if(!workload.hidden)publishProjection(true,true);}return;}
 if(data?.type==='scope-roster'){
   workerRoster.update(data.roster,states);
   recent=recent.filter(event=>workerRoster.accepts(event));
   publishProjection();armFreshness();return;
 }
 if(data?.type==='capture-reset'){
   if(captureBoundary.reset(data.reset)){
     const id=data.reset.moduleId;
     for(const [key,row] of states)if(!id||row.moduleId===id)states.delete(key);
     recent=recent.filter(e=>captureBoundary.accepts(e));
     publishProjection(true,true);
   }
   return;
 }
 if(data?.type==='projection'){publishProjection(true,true);void refreshSharedCheckpoint();return;}
 if(data?.type==='history-request'){
   if(['metrics-start','metrics-read','metrics-stop'].includes(data.action)){
     const value=data.action==='metrics-start'?(measurements.start(),{started:true}):data.action==='metrics-stop'?measurements.stop():measurements.read();
     send({type:'history-response',requestId:data.requestId,ok:true,value});return;
   }
   void handleHistory(data.action,data.args).then(value=>{if(data.action==='retention-set'){lastMaintenance=0;schedule();}send({type:'history-response',requestId:data.requestId,ok:true,value});},error=>send({type:'history-response',requestId:data.requestId,ok:false,reason:/^[A-Z_]{1,64}$/.test(error?.message)?error.message:'HISTORY_UNAVAILABLE'}));return;
 }
 if(data?.type==='history'){
   if(historyBusy){send({type:'history-error',requestId:data.requestId,reason:'BUSY'});return;}
   historyBusy=true;
   void(async()=>{try{const page=await readHistoryPage(await database(),data.before,data.limit);send({type:'history',requestId:data.requestId,...page});}
     catch{send({type:'history-error',requestId:data.requestId});}finally{historyBusy=false;}})();return;
 }
 if(data?.type!=='append'||!Array.isArray(data.events)||!data.events.length||data.events.length>101)return;
 workload=data.workload||workload;
 // Fast path: update current health immediately, independent of hash/IDB.
 // Events stay in ingress order; no priority reordering within a trace.
 const measuredAt=measurements.time();
 try{
   for(const event of data.events){
     if(!captureBoundary.accepts(event)||!workerRoster.accepts(event))continue;
     if(applyReceipt(states,event)===false)projectionOverflow++;
     if(historyState==='pending'&&!continuityOverflow){
       if(recent.length>=500){recent=[];continuityOverflow=true;}else recent.push(event);
     }
   }
   const lost=enqueueJournal(queue,data.events,clock());
   measurements.record('ingest',measuredAt,data.events.length,{pending:queue.length});
   send({type:'ack',batchId:data.batchId,pending:queue.length});
   result(lost,false);
   publishProjection(data.events.some(isUrgent));if(freshnessTimer===null)armFreshness();schedule();
 }catch{send({type:'nack',batchId:data.batchId});}
};
