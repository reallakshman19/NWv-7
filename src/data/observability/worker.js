import {openJournal,appendSegment,pruneJournal,readHistoryPage,readIncidentCheckpointSnapshot} from './journal.js';
import {createIdleTaskEngine} from './idleTaskEngine.js';
import {expandObservation} from './compactObservation.js';
import {applyReceipt,getProjection} from './projection.js';
import {mergeHistoricalCheckpoint,historicalIncidents} from './continuity.js';
import {enqueueJournal,planWorkerTask,WORKER_POLICY,isUrgent,projectionDelay,canRunDeferred} from './workerScheduler.js';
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

let maintenanceCursor=0,historyTouched=false;
let dbPromise=null,lastMaintenance=Date.now(),workload={mode:'startup'},timer=null,timerAt=0,running=false;
const states=new Map(),queue=[];
let historyState='pending',priorRows=[],recent=[],continuityOverflow=false,projectionOverflow=0;
let checkpointAt=null,checkpointReadAt=null,checkpointRefresh=null;
const projection=()=>({...getProjection(states),captureRevision:captureBoundary.revision,projectionOverflow,scopeRetirement:workerRoster.summary(),continuity:{state:historyState,overflow:continuityOverflow,checkpointAt,checkpointReadAt},historicalIncidents:historicalIncidents(priorRows)});
async function hydrateContinuity(db,grant){
 if(historyState!=='pending')return;
 try{
   const value=await readIncidentCheckpointSnapshot(db);if(grant&&!grant.valid())return;priorRows=value.rows;checkpointAt=value.updatedAt;checkpointReadAt=Date.now();
   const merged=mergeHistoricalCheckpoint(states,priorRows,recent,continuityOverflow);
   historyState=merged?'restored':'partial';
 }catch{historyState='unavailable';}
 finally{if(historyState!=='pending'){recent=[];publishProjection();}}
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
const tasks=createIdleTaskEngine({
 request:grant=>send({type:'idle-demand',...grant}),
 withLock:fn=>globalThis.navigator?.locks?.request
   ?navigator.locks.request('nw-diagnostics-deferred-unit',{ifAvailable:true},lock=>lock?fn():undefined)
   :fn()
});
const handleHistory=createHistoryRequests({database,runUnit:(fn,options)=>tasks.enqueue(fn,options)});
const historyControllers=new Map();
function setWorkload(next){workload=next||workload;tasks.update(workload);}
function result(events,persisted){
 if(events.length)send({type:'persist-result',sequences:events.map(e=>e.sequence),persisted,pending:queue.length});
}
function schedule(delay=0){
 if(!canRunDeferred(workload)){if(timer!==null)clearTimeout(timer);timer=null;timerAt=0;return;}
 const at=clock()+delay;
 if(timer!==null&&timerAt<=at)return;
 if(timer!==null)clearTimeout(timer);
 timerAt=at;timer=setTimeout(()=>{timer=null;timerAt=0;void pump();},delay);
}
function plan(){
 return planWorkerTask({now:clock(),oldestAt:queue[0]?.queuedAt??null,pending:queue.length,workload,
  maintenanceDue:historyTouched&&clock()-lastMaintenance>=WORKER_POLICY.maintenanceIntervalMs});
}
// Every deferred turn owns one revocable grant. No busy polling and no
// catch-up burst: the next turn always yields to worker control messages.
const maintenanceSteps=[
 db=>pruneJournal(db,clock(),{maxSegments:10}),
 db=>backfillHistoryIndex(db,10),
 db=>pruneAggregates(db,clock(),50),
 db=>compactRetentionAnchors(db,20),
 db=>compactExpiredSessions(db,20),
 ()=>refreshSharedCheckpoint(),
];
function scheduleNext(){
 if(!canRunDeferred(workload))return;
 const next=plan();
 if(next.kind==='wait'){
   if(historyTouched||queue.length)schedule(Math.max(1,WORKER_POLICY.maintenanceIntervalMs-(clock()-lastMaintenance)));
 }else schedule(WORKER_POLICY.idleDelayMs);
}
async function pump(){
 if(running||!canRunDeferred(workload))return;
 const task=plan();if(task.kind==='wait'){scheduleNext();return;}
 running=true;
 try{
   await tasks.enqueue(async grant=>{
     const db=await database();
     if(!grant.valid())return;
     if(historyState==='pending'){await hydrateContinuity(db,grant);return;}
     if(task.kind==='maintenance'){
       const measuredAt=measurements.time();
       await maintenanceSteps[maintenanceCursor](db);
       maintenanceCursor++;if(maintenanceCursor===maintenanceSteps.length){maintenanceCursor=0;lastMaintenance=clock();}
       measurements.record('maintenance',measuredAt);return;
     }
     const group=splitSessionRuns(queue.slice(0,Math.min(task.count,grant.maxOperations)).map(e=>e.event))[0]||[];
     if(!group.length||!grant.valid())return;
     const age=clock()-(queue[0]?.queuedAt??clock()),measuredAt=measurements.time();
     queue.splice(0,group.length);
     let persisted=false;
     try{await appendSegment(db,group);persisted=true;result(group,true);}
     catch{result(group,false);lastMaintenance=0;}
     finally{measurements.record('persist',measuredAt,group.length,{ok:persisted,age});}
   });
 }catch{
   const pending=queue.splice(0,task.count||0).map(e=>e.event);
   result(pending,false);lastMaintenance=clock();maintenanceCursor=0;
 }finally{running=false;scheduleNext();}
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
 if(data?.type==='idle-grant'){void tasks.offer(data);return;}
 if(data?.type==='workload'){const wasHidden=workload.hidden;setWorkload(data.workload);schedule();if(wasHidden!==workload.hidden){armFreshness();if(!workload.hidden)publishProjection(true,true);}return;}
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
 if(data?.type==='projection'){publishProjection(true,true);if(historyTouched){lastMaintenance=0;schedule();}return;}
 if(data?.type==='history-cancel'){historyControllers.get(data.requestId)?.abort();return;}
 if(data?.type==='history-request'){
   if(['metrics-start','metrics-read','metrics-stop'].includes(data.action)){
     const value=data.action==='metrics-start'?(measurements.start(),{started:true}):data.action==='metrics-stop'?measurements.stop():measurements.read();
     send({type:'history-response',requestId:data.requestId,ok:true,value});return;
   }
   historyTouched=true;
   const controller=new AbortController();historyControllers.set(data.requestId,controller);
   void handleHistory(data.action,data.args,controller.signal).then(value=>{if(data.action==='retention-set'){lastMaintenance=0;schedule();}if(!controller.signal.aborted)send({type:'history-response',requestId:data.requestId,ok:true,value});},error=>{if(!controller.signal.aborted)send({type:'history-response',requestId:data.requestId,ok:false,reason:/^[A-Z_]{1,64}$/.test(error?.message)?error.message:'HISTORY_UNAVAILABLE'});}).finally(()=>historyControllers.delete(data.requestId));return;
 }
 if(data?.type==='history'){
   if(historyBusy){send({type:'history-error',requestId:data.requestId,reason:'BUSY'});return;}
   historyBusy=true;
   void(async()=>{try{const page=await tasks.enqueue(async()=>readHistoryPage(await database(),data.before,data.limit),{priority:'interactive'});send({type:'history',requestId:data.requestId,...page});}
     catch{send({type:'history-error',requestId:data.requestId});}finally{historyBusy=false;}})();return;
 }
 if(data?.type!=='append'||!Array.isArray(data.events)||!data.events.length||data.events.length>101)return;
 setWorkload(data.workload);
 // Fast path: update current health immediately, independent of hash/IDB.
 // Events stay in ingress order; no priority reordering within a trace.
 const measuredAt=measurements.time();
 try{
   const captured=[],live=[],events=data.events.map(expandObservation);
   for(let i=0;i<events.length;i++){
     const event=events[i];
     if(data.events[i].liveOnly===true)live.push(event);else captured.push(event);
     if(!captureBoundary.accepts(event)||!workerRoster.accepts(event))continue;
     if(applyReceipt(states,event)===false)projectionOverflow++;
     if(historyState==='pending'&&!continuityOverflow){
       if(recent.length>=500){recent=[];continuityOverflow=true;}else recent.push(event);
     }
   }
   if(captured.length)historyTouched=true;
   const lost=enqueueJournal(queue,captured,clock());
   measurements.record('ingest',measuredAt,data.events.length,{pending:queue.length});
   send({type:'ack',batchId:data.batchId,pending:queue.length});
   result(lost,false);
   if(live.length)send({type:'live-result',sequences:live.map(e=>e.sequence),pending:queue.length});
   publishProjection(events.some(isUrgent));if(freshnessTimer===null)armFreshness();schedule();
 }catch{send({type:'nack',batchId:data.batchId});}
};
