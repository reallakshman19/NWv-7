import {openLegacyJournal} from './journal.js';
import {createIdleTaskEngine} from './idleTaskEngine.js';
import {expandObservation} from './compactObservation.js';
import {applyReceipt,getProjection,operationKey} from './projection.js';
import {isUrgent,projectionDelay} from './workerScheduler.js';
import {createHistoryRequests} from './historyRequests.js';
import {createWorkerMeasurements} from './workerMeasurements.js';
import {createWorkerRoster} from './workerRoster.js';
import {createSessionHistory} from './sessionHistory.js';
import {createGitHubHistory,readProducerHistory,filterPublishedEvents} from './githubHistory.js';
const roster=createWorkerRoster(),measurements=createWorkerMeasurements(),states=new Map(),history=createSessionHistory(),github=createGitHubHistory();
const send=data=>self.postMessage(data),clock=()=>Date.now();
let workload={mode:'startup'},networkController=null,legacy=null,projectionOverflow=0,projectionTimer=null,lastProjectionAt=0,projectionDueAt=0,freshnessTimer=null;
const tasks=createIdleTaskEngine({request:g=>send({type:'idle-demand',...g}),
 withLock:fn=>globalThis.navigator?.locks?.request?navigator.locks.request('nw-diagnostics-deferred-unit',{ifAvailable:true},lock=>lock?fn():undefined):fn()});
const database=()=>legacy||(legacy=openLegacyJournal().catch(error=>{legacy=null;throw error;}));
const legacyHistory=createHistoryRequests({database,runUnit:(fn,options)=>tasks.enqueue(fn,options)});
const requests=new Map();
function status(){send({type:'storage-status',storage:history.status(),github:github.status()});}
function updateWorkload(next){workload=next||workload;if(workload.mode!=='idle'||workload.hidden||workload.cpuAvailable===false||workload.networkAvailable===false)networkController?.abort();tasks.update(workload);}
function networkUnit(fn,signal){
 return tasks.enqueue(async grant=>{
   if(!grant.networkAllowed())throw Error('GITHUB_DEFERRED');
   const controller=new AbortController(),abort=()=>controller.abort();networkController=controller;
   signal?.addEventListener('abort',abort,{once:true});
   const timeout=setTimeout(abort,20000);
   try{return await fn(controller.signal);}
   catch(error){if(controller.signal.aborted&&!signal?.aborted)throw Error('GITHUB_DEFERRED');throw error;}
   finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);if(networkController===controller)networkController=null;}
 },{priority:'interactive',network:true,signal});
}
function projection(){
 return {...getProjection(states),projectionOverflow,scopeRetirement:roster.summary(),continuity:{state:'session-only',overflow:false},historicalIncidents:[]};
}
function publishProjection(urgent=false,force=false){
 const emit=()=>{projectionTimer=null;projectionDueAt=0;lastProjectionAt=clock();const at=measurements.time();send({type:'projection',projection:projection()});measurements.record('projection',at);};
 const now=clock(),delay=force?0:projectionDelay(now,lastProjectionAt,urgent),due=now+delay;
 if(projectionTimer!==null&&projectionDueAt<=due)return;
 if(projectionTimer!==null)clearTimeout(projectionTimer);projectionDueAt=due;projectionTimer=setTimeout(emit,delay);
}
function armFreshness(){if(freshnessTimer!==null)clearTimeout(freshnessTimer);freshnessTimer=null;if(!states.size||workload.hidden)return;freshnessTimer=setTimeout(()=>{freshnessTimer=null;publishProjection();armFreshness();},60000);}
async function request(action,args,signal){
 const unit=fn=>tasks.enqueue(fn,{priority:'interactive',signal});
 switch(action){
 case 'search':{
   const job=await unit(()=>history.createSearch(args));while(!await unit(()=>job.step(64))){/* each slice requires a fresh idle grant */}return unit(()=>job.result());
 }
 case 'aggregates':return unit(()=>history.aggregates(args));
 case 'storage-status':return {storage:history.status(),github:github.status()};
 case 'github-connect':{const value=await networkUnit(s=>github.connect(args,s),signal);status();return value;}
 case 'github-disconnect':{const value=github.disconnect();status();return value;}
 case 'github-publish':{
   const snapshot=await unit(()=>{const rows=history.snapshot(),day=rows[0]&&new Date(rows[0].observedAt).toISOString().slice(0,10);return rows.filter(e=>new Date(e.observedAt).toISOString().slice(0,10)===day).slice(0,100);});
   if(!snapshot.length)return {count:0,remaining:history.status().retained};
   let batch=snapshot,value;
   while(batch.length){try{const transitions=await unit(()=>history.transitions(batch));value=await networkUnit(s=>github.publish(batch,s,transitions),signal);break;}catch(error){if(error.message!=='GITHUB_BATCH_LIMIT'||batch.length===1)throw error;batch=batch.slice(0,Math.ceil(batch.length/2));}}
   await tasks.enqueue(()=>history.acknowledge(value.eventIds,value.id),{priority:'interactive'});status();return {...value,remaining:history.status().retained};
 }
 case 'github-search':{
   const day=args.day,{files,truncated}=await networkUnit(s=>github.list(day,s),signal);
   const offset=Math.max(0,Math.floor(Number(args.offset)||0)),rows=[],max=Math.min(files.length,offset+4);
   for(let i=offset;i<max;i++){
     const batch=await networkUnit(s=>github.read(day,files[i],s),signal);
     const matched=await unit(()=>filterPublishedEvents(batch.events,args,batch.transitions));
     if(matched.length)rows.push({id:files[i],events:matched,transitions:batch.transitions.filter(t=>matched.some(e=>e.eventId===t.eventId))});
   }
   return {rows,next:max<files.length?max:null,truncated,day};
 }
 case 'producer-history':return networkUnit(s=>readProducerHistory(args.repo,args.day,s),signal);
 case 'session-export':return unit(()=>({kind:'volatile-observations',version:1,exportedAt:clock(),...history.status(),events:history.snapshot()}));
 case 'archive-manifest':case 'archive-page':case 'verify-start':case 'verify-chunk':case 'verify-finish':case 'verify-cancel':case 'recovered-history':case 'retention-get':
   return legacyHistory(action,args,signal);
 default:throw Error('UNKNOWN_HISTORY_REQUEST');
 }
}
self.onmessage=({data})=>{
 if(data?.type==='idle-grant'){void tasks.offer(data);return;}
 if(data?.type==='workload'){const hidden=workload.hidden;updateWorkload(data.workload);if(hidden!==workload.hidden){armFreshness();if(!workload.hidden)publishProjection(true,true);}return;}
 if(data?.type==='scope-roster'){roster.update(data.roster,states);publishProjection();armFreshness();return;}
 if(data?.type==='projection'){publishProjection(true,true);return;}
 if(data?.type==='history-cancel'){requests.get(data.requestId)?.abort();return;}
 if(data?.type==='history-request'){
   if(['metrics-start','metrics-read','metrics-stop'].includes(data.action)){
     const value=data.action==='metrics-start'?(measurements.start(),{started:true}):data.action==='metrics-stop'?measurements.stop():measurements.read();
     send({type:'history-response',requestId:data.requestId,ok:true,value});return;
   }
   const controller=new AbortController();requests.set(data.requestId,controller);
   void request(data.action,data.args||{},controller.signal).then(value=>{if(!controller.signal.aborted)send({type:'history-response',requestId:data.requestId,ok:true,value});},error=>{if(!controller.signal.aborted)send({type:'history-response',requestId:data.requestId,ok:false,reason:/^[A-Z_]{1,64}$/.test(error?.message)?error.message:'HISTORY_UNAVAILABLE'});}).finally(()=>requests.delete(data.requestId));return;
 }
 if(data?.type!=='append'||!Array.isArray(data.events)||!data.events.length||data.events.length>101)return;
 updateWorkload(data.workload);const at=measurements.time();
 try{
   let urgent=false;
   for(const raw of data.events){const event=expandObservation(raw);urgent=urgent||isUrgent(event);
     let transition=null;
     if(roster.accepts(event)){
       const key=operationKey(event),prior=states.get(key)?.state?.incident;
       if(applyReceipt(states,event)===false)projectionOverflow++;
       const state=states.get(key)?.state,current=state?.incident;
       if(current&&state.lastSequence===event.sequence&&state.lastResultAt===event.observedAt&&(current.state==='active'||prior?.state==='active'&&current.state==='recovered'))transition={incidentId:current.id,eventId:event.eventId,operationKey:key,observedAt:event.observedAt,state:current.state,transition:prior?.id!==current.id?'detected':prior?.state!==current.state?'recovered':'observed'};
     }
     if(!raw.liveOnly)history.append(event,transition);
   }
   measurements.record('ingest',at,data.events.length,{pending:0});
   send({type:'ack',batchId:data.batchId,pending:0});
   // Accepted into volatile history or live state; this is not a disk or GitHub commit.
   send({type:'live-result',sequences:data.events.map(e=>e.sequence),pending:0});status();
   publishProjection(urgent);if(freshnessTimer===null)armFreshness();
 }catch{send({type:'nack',batchId:data.batchId});}
};
