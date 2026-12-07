import {createIdleTaskEngine} from './idleTaskEngine.js';
import {expandObservation} from './compactObservation.js';
import {applyReceipt,operationKey} from './projection.js';
import {createProjectionCache} from './projectionCache.js';
import {createAutoPublication} from './autoPublication.js';
import {projectionDelay} from './workerScheduler.js';
import {selectProjectionWork,needsFastProjection} from './projectionWork.js';
import {createWorkerMeasurements} from './workerMeasurements.js';
import {createWorkerRoster} from './workerRoster.js';
import {createIncidentHistory} from './incidentHistory.js';
import {projectOperation} from './projection.js';
import {createSessionHistory} from './sessionHistory.js';
import {createPublicationCustody} from './publicationCustody.js';
import {createGitHubHistory,readProducerHistory,filterPublishedEvents,pagePublishedFiles} from './githubHistory.js';
const incidents=createIncidentHistory(),roster=createWorkerRoster(),measurements=createWorkerMeasurements(),states=new Map(),history=createSessionHistory(),github=createGitHubHistory();
const send=data=>self.postMessage(data),clock=()=>Date.now();
let workload={mode:'startup'},networkController=null,legacy=null,projectionOverflow=0,projectionTimer=null,lastProjectionAt=0,projectionDueAt=0,pendingProjection=null,freshnessTimer=null,freshnessDueAt=Infinity,projectionJob=null,projectionDirty=false,projectionRevision=0,recoveredLiveFaults=0;
const tasks=createIdleTaskEngine({request:g=>send({type:'idle-demand',...g}),withdraw:g=>send({type:'idle-withdraw',...g}),
 withLock:fn=>globalThis.navigator?.locks?.request?navigator.locks.request('nw-diagnostics-deferred-unit',{ifAvailable:true},lock=>lock?fn():undefined):fn()});
// Legacy migration code is loaded only on explicit history inspection, never
// on worker creation or live-health publication. Keep all old bytes read-only.
let legacyHandler=null;
const database=()=>legacy||(legacy=import('./journal.js').then(m=>m.openLegacyJournal()).catch(error=>{legacy=null;throw error;}));
async function legacyHistory(action,args,signal){
 if(!legacyHandler)legacyHandler=import('./historyRequests.js').then(m=>m.createHistoryRequests({database,runUnit:(fn,options)=>tasks.enqueue(fn,options)})).catch(error=>{legacyHandler=null;throw error;});
 const handler=await legacyHandler;signal?.throwIfAborted();return handler(action,args,signal);
}
const requests=new Map(),projectionCache=createProjectionCache();let workerPolicy={publicationBatch:32,publicationIntervalMs:30000,revision:0,version:'smart-worker-2'};
const custody=createPublicationCustody();let publishing=false,lastStatusSignature='',targetCommand=0;
const targetKey=()=>{const s=github.status();return s.connected?JSON.stringify([s.repositoryId===null?s.repo.toLowerCase():s.repositoryId,s.branch]):null;};
const auto=createAutoPublication({publish:signal=>publishNext(signal,'routine'),canRun:()=>workload.mode==='idle'&&!workload.hidden&&workload.cpuAvailable!==false&&workload.networkAvailable!==false&&github.status().connected&&!requests.size,pending:()=>!!(custody.get(targetKey())||history.status().retained),interval:()=>workerPolicy.publicationIntervalMs,onState:()=>status()});
function status(){const storage=history.status(),remote={...github.status(),...auto.state(),connectionRevision:github.connectionRevision(),...custody.status(targetKey())},signature=JSON.stringify([storage,remote]);if(signature===lastStatusSignature)return;lastStatusSignature=signature;send({type:'storage-status',storage,github:remote});}
function updateWorkload(next){workload=next||workload;if(workload.mode!=='idle'||workload.hidden||workload.cpuAvailable===false||workload.networkAvailable===false)networkController?.abort();tasks.update(workload);auto.workloadChanged();}
function networkUnit(fn,signal,priority='interactive'){
 return tasks.enqueue(async grant=>{
   if(!grant.networkAllowed())throw Error('GITHUB_DEFERRED');
   const controller=new AbortController(),abort=()=>controller.abort();networkController=controller;
   signal?.addEventListener('abort',abort,{once:true});
   const timeout=setTimeout(abort,20000);
   try{return await fn(controller.signal);}
   catch(error){if(controller.signal.aborted&&!signal?.aborted)throw Error('GITHUB_DEFERRED');throw error;}
   finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);if(networkController===controller)networkController=null;}
 },{priority,network:true,signal});
}
function decorated(value){const {rows,evicted,limit}=incidents.summary();return {...value,projectionOverflow,scopeRetirement:roster.summary(),continuity:{state:recoveredLiveFaults?'recovered-live-faults-partial':'session-only',overflow:false,recoveredLiveFaults},historicalIncidents:rows,incidentHistoryCoverage:{evicted,limit,basis:'volatile-observed-closures'}};}
function emitProjection(value,at){lastProjectionAt=clock();send({type:'projection',projection:decorated(value)});measurements.record('projection',at);}
async function deferredProjection(){
 if(projectionJob){projectionDirty=true;return;}
 const controller=new AbortController(),revision=projectionRevision;
 projectionJob=controller;projectionDirty=false;
 const unit=fn=>tasks.enqueue(fn,{signal:controller.signal,priority:'routine'});
 try{
   const job=await unit(()=>projectionCache.createJob(states));
   while(!await unit(grant=>{const at=measurements.time();const done=job.step(grant.maxOperations||12,grant.budgetMs||2,grant.shouldYield);measurements.record('projection-slice',at);return done;})){/* yield for a renewed idle grant */}
   const value=await unit(()=>{const at=measurements.time();const projected=job.result();measurements.record('projection-slice',at);return projected;});
   if(!controller.signal.aborted&&revision===projectionRevision){const at=measurements.time();emitProjection(value,at);}
   else if(!controller.signal.aborted)projectionDirty=true;
 }catch{/* cancelled or superseded; production is unaffected */}
 finally{if(projectionJob===controller){projectionJob=null;if(projectionDirty)publishProjection();}}
}
function publishProjection(urgent=false,force=false){
 const fast=urgent||force||!lastProjectionAt;
 if(fast&&projectionJob){projectionRevision++;projectionJob.abort();projectionJob=null;projectionDirty=false;}
 else if(!fast&&projectionJob){projectionDirty=true;return;}
 const now=clock(),delay=force?0:projectionDelay(now,lastProjectionAt,urgent),next={fast,force,due:now+delay};
 const selected=selectProjectionWork(pendingProjection,next);
 if(selected===pendingProjection)return;
 if(projectionTimer!==null)clearTimeout(projectionTimer);
 pendingProjection=selected;projectionDueAt=selected.due;
 projectionTimer=setTimeout(()=>{
   projectionTimer=null;projectionDueAt=0;pendingProjection=null;
   if(selected.fast){const at=measurements.time();emitProjection(projectionCache.project(states,selected.force),at);}
   else void deferredProjection();
 },Math.max(0,selected.due-clock()));
}
function armFreshness(){
 const now=clock(),due=!states.size||workload.hidden?Infinity:projectionCache.nextDeadline(states,now);
 // Avoid resetting an existing timer when an earlier valid check is already
 // scheduled. Clamp long deadlines to the browser's signed timeout range.
 if(freshnessTimer!==null&&Number.isFinite(due)&&freshnessDueAt<=due)return;
 if(freshnessTimer!==null)clearTimeout(freshnessTimer);freshnessTimer=null;freshnessDueAt=Infinity;
 if(!Number.isFinite(due))return;
 const delay=Math.max(1,Math.min(2147483647,due-now));freshnessDueAt=now+delay;
 freshnessTimer=setTimeout(()=>{freshnessTimer=null;freshnessDueAt=Infinity;publishProjection();armFreshness();},delay);
}
async function publishNext(signal,priority='interactive'){
 if(publishing)throw Error('GITHUB_PUBLICATION_BUSY');
 if(!github.status().connected)throw Error('GITHUB_PRIVATE_REPOSITORY_REQUIRED');
 publishing=true;const target=targetKey(),revision=github.connectionRevision();
 const checkTarget=()=>{if(targetKey()!==target||github.connectionRevision()!==revision)throw Error('GITHUB_TARGET_CHANGED');};
 const unit=fn=>tasks.enqueue(()=>{checkTarget();return fn();},{priority,signal});
 try{
   let batch=custody.get(target);
   if(!batch)batch=await unit(()=>{const rows=history.publicationBatch(workerPolicy.publicationBatch);return rows?custody.put(target,{...rows,writeAttempted:false}):null;});
   if(!batch)return {count:0,remaining:history.status().retained};
   while(batch){
     checkTarget();
     try{
       const current=batch;
       const value=await github.publish(current.events,signal,current.transitions,committed=>{
         history.acknowledge(committed.eventIds,committed.id);custody.acknowledge(target,current);status();
       },{cpu:unit,network:fn=>networkUnit(fn,signal,priority),prepared:current.prepared,
          onPrepared:value=>{current.prepared=value;},onWriteAttempt:()=>{current.writeAttempted=true;status();}});
       return {...value,remaining:history.status().retained};
     }catch(error){
       if(error.message!=='GITHUB_BATCH_LIMIT'||batch.events.length===1||batch.writeAttempted)throw error;
       const events=batch.events.slice(0,Math.ceil(batch.events.length/2)),ids=new Set(events.map(e=>e.eventId));
       batch=custody.put(target,{events,transitions:batch.transitions.filter(t=>ids.has(t.eventId)),writeAttempted:false});
     }
   }
 }finally{publishing=false;status();}
}
async function request(action,args,signal){
 const unit=fn=>tasks.enqueue(fn,{priority:'interactive',signal});
 switch(action){
 case 'scheduler-status':return {...tasks.status(),projectionCache:projectionCache.metrics(),policy:workerPolicy};
 case 'search':{
   const job=await unit(()=>history.createSearch(args));while(!await unit(grant=>job.step(Math.max(4,(grant.maxOperations||4)*4),grant.shouldYield))){/* each slice requires a fresh idle grant */}return unit(()=>job.result());
 }
 case 'aggregates':{const job=await unit(()=>history.createAggregateJob(args));while(!await unit(grant=>job.step(Math.max(4,(grant.maxOperations||4)*4),grant.shouldYield))){}return unit(()=>job.result());}
 case 'storage-status':return {storage:history.status(),github:{...github.status(),...auto.state(),connectionRevision:github.connectionRevision(),...custody.status(targetKey())}};
 case 'github-connect':{
   const command=++targetCommand;auto.setEnabled(false);networkController?.abort();github.disconnect();status();
   const value=await networkUnit(s=>{if(command!==targetCommand)throw Error('GITHUB_TARGET_CHANGED');return github.connect(args,s);},signal);
   if(command!==targetCommand)throw Error('GITHUB_TARGET_CHANGED');
   // Other targets retain their own bounded volatile custody; never reuse their
   // prepared bytes against this connection.
   status();return value;
 }
 case 'github-disconnect':{targetCommand++;auto.setEnabled(false);networkController?.abort();const value=github.disconnect();status();return value;}
 case 'github-auto':if(args.enabled&&!github.status().connected)throw Error('GITHUB_PRIVATE_REPOSITORY_REQUIRED');return auto.setEnabled(args.enabled===true);
 case 'github-publish':return publishNext(signal);
 case 'github-search':{
    const revision=github.connectionRevision(),repository=github.status().repo;
    const checkTarget=()=>{if(github.connectionRevision()!==revision)throw Error('GITHUB_TARGET_CHANGED');};
   const day=args.day,{files,truncated}=await networkUnit(s=>{checkTarget();return github.list(day,s);},signal);
    checkTarget();
   const cursor=await unit(()=>pagePublishedFiles(files,args.after||null)),rows=[];
   for(const file of cursor.files){
     const batch=await networkUnit(s=>{checkTarget();return github.read(day,file,s);},signal);
      checkTarget();
     const matched=await unit(()=>filterPublishedEvents(batch.events,args,batch.transitions));
     if(matched.length)rows.push({id:file,events:matched,transitions:batch.transitions.filter(t=>matched.some(e=>e.eventId===t.eventId))});
   }
   checkTarget();return {rows,next:cursor.next,truncated,day,module:args.dimension==='module'?args.value||'':'',repository,connectionRevision:revision};
 }
 case 'producer-history':return networkUnit(s=>readProducerHistory(args.repo,args.day,s),signal);
 case 'session-export':return unit(()=>({kind:'volatile-observations',version:1,exportedAt:clock(),...history.status(),events:history.snapshot()}));
 case 'archive-manifest':case 'archive-page':case 'verify-start':case 'verify-chunk':case 'verify-finish':case 'verify-cancel':case 'recovered-history':case 'retention-get':
   return legacyHistory(action,args,signal);
 default:throw Error('UNKNOWN_HISTORY_REQUEST');
 }
}
self.onmessage=({data})=>{
 if(data?.type==='worker-policy'){const p=data.policy;if(Number.isSafeInteger(p?.revision)&&p.revision>=workerPolicy.revision&&Number.isInteger(p.publicationBatch)&&p.publicationBatch>=1&&p.publicationBatch<=64&&Number.isInteger(p.publicationIntervalMs)&&p.publicationIntervalMs>=15000&&p.publicationIntervalMs<=300000)workerPolicy={publicationBatch:p.publicationBatch,publicationIntervalMs:p.publicationIntervalMs,revision:p.revision,version:'smart-worker-2'};return;}
 if(data?.type==='restore-live-faults'){
   // Recovery seeds restore actual unresolved live faults, never duplicate
   // historical receipts or assert lost history is complete.
   if(Array.isArray(data.events)){for(const event of data.events.slice(0,64))if(roster.accepts(event)&&applyReceipt(states,event)!==false)recoveredLiveFaults++;if(recoveredLiveFaults){publishProjection(true);armFreshness();}}
   return;
 }
 if(data?.type==='idle-grant'){void tasks.offer(data);return;}
 if(data?.type==='workload'){const hidden=workload.hidden;updateWorkload(data.workload);if(hidden!==workload.hidden){armFreshness();if(!workload.hidden)publishProjection(true,true);}return;}
 if(data?.type==='scope-roster'){roster.update(data.roster,states,row=>incidents.record(row,'retired',clock()));publishProjection();armFreshness();return;}
 if(data?.type==='projection'){publishProjection(true,true);return;}
 if(data?.type==='history-cancel'){requests.get(data.requestId)?.abort();return;}
 if(data?.type==='history-request'){
   if(['metrics-start','metrics-read','metrics-stop'].includes(data.action)){
     const value=data.action==='metrics-start'?(measurements.start(),{started:true}):data.action==='metrics-stop'?measurements.stop():measurements.read();
     send({type:'history-response',requestId:data.requestId,ok:true,value:value?{...value,scheduler:tasks.status()}:value});return;
   }
   const controller=new AbortController();requests.set(data.requestId,controller);
   // User investigation takes precedence over autonomous transfer.
   if(auto.state().autoRunning)auto.workloadChanged();
   void request(data.action,data.args||{},controller.signal).then(value=>{if(!controller.signal.aborted)send({type:'history-response',requestId:data.requestId,ok:true,value});},error=>{if(!controller.signal.aborted)send({type:'history-response',requestId:data.requestId,ok:false,reason:/^[A-Z_]{1,64}$/.test(error?.message)?error.message:'HISTORY_UNAVAILABLE'});}).finally(()=>{requests.delete(data.requestId);auto.wake();});return;
 }
 if(data?.type!=='append'||!Array.isArray(data.events)||!data.events.length||data.events.length>101)return;
 updateWorkload(data.workload);const at=measurements.time();
 try{
   let urgent=false,changed=false;
   for(const raw of data.events){const event=expandObservation(raw);
     let transition=null;
     if(roster.accepts(event)){
       const key=operationKey(event),beforeRow=states.get(key),before=beforeRow?.state,prior=before?.incident;
       if(applyReceipt(states,event)===false){projectionOverflow++;changed=true;}
       const afterRow=states.get(key),state=afterRow?.state,current=state?.incident;
       if(afterRow!==beforeRow){changed=true;urgent=urgent||needsFastProjection(before,state,raw);}
       if(current&&state.lastSequence===event.sequence&&state.lastResultAt===event.observedAt&&(current.state==='active'||prior?.state==='active'&&current.state==='recovered')){transition={incidentId:current.id,eventId:event.eventId,operationKey:key,observedAt:event.observedAt,state:current.state,transition:prior?.id!==current.id?'detected':prior?.state!==current.state?'recovered':'observed',...(current.previousIncidentId?{previousIncidentId:current.previousIncidentId,lineageId:current.lineageId}:{})};if(transition.transition==='recovered')incidents.record(projectOperation(afterRow,event.observedAt),'recovered',event.observedAt);}
     }
     if(!raw.liveOnly)history.append(event,transition);
   }
   measurements.record('ingest',at,data.events.length,{pending:0});
   // One acknowledgement settles volatile custody; not a disk or GitHub commit.
   send({type:'ack',batchId:data.batchId,pending:0,volatileAccepted:true});status();
   if(changed){publishProjection(urgent);armFreshness();}auto.wake();
 }catch{send({type:'nack',batchId:data.batchId});}
};
