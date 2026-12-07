import {normalizeReceipt} from './contracts.js';
import {snapshotObservation} from './compactObservation.js';
import {createJournalSession} from './sessionRetention.js';
import {createDispatch} from './dispatch.js';
import {createActivityCoordinator,attachBrowserActivity} from './activityCoordinator.js';
import {MODULE_IDS} from './policies.js';
import {scopeRoster} from './scopeRoster.js';
import {createPeerActivity} from './peerActivity.js';
import {createEmergencyHealth} from './emergencyHealth.js';
import {normalizeWorkerOverrides} from './smartWorkerPolicy.js';
// Only canonical receipts use this path. Legacy diagnostic details are never
// persisted automatically because they may contain arbitrary private values.
const currentSession=createJournalSession();
const emergency=createEmergencyHealth();
let workerProfile='balanced',workerConfig=Object.freeze({profile:'balanced',overrides:{},invalid:[],revision:0});
const workerPolicyListeners=new Set();
export const getWorkerProfile=()=>workerProfile;
export const subscribeWorkerProfile=fn=>{workerPolicyListeners.add(fn);return()=>workerPolicyListeners.delete(fn);};
export const getWorkerConfig=()=>workerConfig;
export function configureWorker(value,raw={}){if(!['conservative','balanced'].includes(value))return;const {values,invalid}=normalizeWorkerOverrides(raw);workerProfile=value;workerConfig=Object.freeze({profile:value,overrides:Object.freeze(values),invalid:Object.freeze(invalid),revision:workerConfig.revision+1});dispatch?.configureWorker(value,values,workerConfig.revision);notify(workerPolicyListeners);}
export function setWorkerProfile(value){if(value!==workerProfile)configureWorker(value,{});}
export const getDiagnosticSchedulingStatus=()=>dispatch?.schedulingStatus()||null;
let seq=0,dispatch=null,mode='summary',lastStatus=null,projection=null;
const projectionListeners=new Set(),statusListeners=new Set(),captureListeners=new Set(),healthStatusListeners=new Set();
let healthStatusKey='';
function notifyHealthStatus(){const s=lastStatus||EMPTY_STATUS,key=[!!s.workerUnsupported,!!s.workerAvailable,s.failures>0,s.persistenceAvailable===false,s.dropped>0||s.totalDropped>0||s.unpersisted>0||s.liveDropped>0||s.storage?.dropped>0||s.sessionLost>0||s.priorSessionEvictions>0,s.priorUncertainBatches>0||s.priorCustodyEvictions>0||s.github?.uncertainEvictions>0].join('|');if(key!==healthStatusKey){healthStatusKey=key;notify(healthStatusListeners);}}
function notify(listeners){for(const listener of listeners){try{listener();}catch{/* advisory */}}}
function rememberFault(event){const changed=emergency.observe(event);if(changed&&!projection)notify(projectionListeners);return changed;}
const moduleModes=new Map();
const FULL_TRACE_MS=30*60000;
let captureExpiryTimer=null;
const activity=createActivityCoordinator({explicitStartup:true});
let detachActivity=null,unsubscribeActivity=null,unsubscribeRoster=null,peerActivity=null;
let localWorkload=null,peerWorkload={peerBusy:false,peerNetwork:false,peerDiscovering:false};
function forwardWorkload(){if(!localWorkload)return;dispatch?.setWorkload({...localWorkload,...peerWorkload,cpuAvailable:localWorkload.cpuAvailable&&!peerWorkload.peerBusy&&!peerWorkload.peerNetwork&&!peerWorkload.peerDiscovering,networkAvailable:localWorkload.networkAvailable&&!peerWorkload.peerBusy&&!peerWorkload.peerNetwork&&!peerWorkload.peerDiscovering});}
function ensureActivity(){if(detachActivity||typeof window==='undefined')return;try{detachActivity=attachBrowserActivity(activity);}catch{/* unsupported browser observer */}}
export function beginProductionActivity(id,stage){try{ensureActivity();return activity.begin(id,stage);}catch{return()=>{};}}
export const getWorkloadStatus=()=>{ensureActivity();return activity.snapshot();};
export function markProductionStartupSettled(){try{ensureActivity();activity.markStartupSettled();}catch{/* advisory */}}
export function noteProductionInteraction(){try{ensureActivity();activity.interaction();}catch{/* advisory */}}
export function setCaptureMode(value,moduleId=null){
  const next=['off','summary','detailed','full'].includes(value)?value:'summary';
  if(moduleId&&!MODULE_IDS.includes(moduleId))return;
  if(moduleId)moduleModes.set(moduleId,{mode:next,expiresAt:next==='full'?Date.now()+FULL_TRACE_MS:null});else {mode=next;globalFullUntil=next==='full'?Date.now()+FULL_TRACE_MS:null;}
  // Capture controls durable history, not live operational observations.
  // Already accepted historical work remains eligible for idle publication.
  scheduleCaptureExpiry();notify(captureListeners);notify(projectionListeners);
}
let globalFullUntil=null;
function scheduleCaptureExpiry(){
 if(captureExpiryTimer!==null)clearTimeout(captureExpiryTimer);captureExpiryTimer=null;
 const deadlines=[globalFullUntil,...[...moduleModes.values()].map(x=>x.expiresAt)].filter(Number.isFinite);
 if(!deadlines.length)return;
 captureExpiryTimer=setTimeout(()=>{captureExpiryTimer=null;const now=Date.now();if(mode==='full'&&globalFullUntil<=now){mode='summary';globalFullUntil=null;}for(const [id,value] of moduleModes)if(value.expiresAt&&value.expiresAt<=now)moduleModes.delete(id);notify(captureListeners);notify(projectionListeners);scheduleCaptureExpiry();},Math.max(1,Math.min(...deadlines)-Date.now()));
}
// Explicit benchmark builds only; normal deployment always starts in summary.
if(import.meta.env?.MODE==='observability-benchmark'){
 const configured=import.meta.env?.VITE_OBSERVABILITY_BENCH_CAPTURE;
 if(['off','summary','detailed','full'].includes(configured)){mode=configured;globalFullUntil=configured==='full'?Date.now()+FULL_TRACE_MS:null;scheduleCaptureExpiry();}
}
export function captureMode(moduleId){
 if(mode==='off')return 'off';
 if(mode==='full'&&Date.now()>=globalFullUntil){mode='summary';globalFullUntil=null;}
 const override=moduleModes.get(moduleId);
 if(override?.expiresAt&&Date.now()>=override.expiresAt){moduleModes.delete(moduleId);return mode;}
 return override?.mode||mode;
}
function nextIdentity(){
  const sessionId=currentSession(),sequence=++seq;
  return {sessionId,sequence,eventId:sessionId+'-'+sequence,observedAt:Date.now()};
}
export function makeReceipt(raw) {return normalizeReceipt(raw,nextIdentity());}
// Fire-and-forget observations do not need a fully materialized canonical
// receipt on the production thread. Detailed captures keep the established
// privacy sanitizer and callers needing a receipt keep makeReceipt unchanged.
export function submitObservation(raw){
  try{
    const liveOnly=captureMode(raw.moduleId)==='off';
    if(liveOnly&&['audit-detail','audit-detail-limit'].includes(raw.operation))return;
    const identity=nextIdentity();
    const event=!liveOnly&&raw.detail?normalizeReceipt(raw,identity):snapshotObservation(raw,identity);
    if(liveOnly)event.liveOnly=true;
    if(rememberFault(event))event.healthPriority=true;getDispatch()?.submit(event);
  }catch{/* advisory */}
}
function getDispatch(){
  if(dispatch)return dispatch;
  if(typeof window==='undefined')return null;
  if(typeof Worker==='undefined'){
    if(!lastStatus?.workerUnsupported){lastStatus={...EMPTY_STATUS,workerUnsupported:true};notify(statusListeners);notifyHealthStatus();}
    return null;
  }
  dispatch=createDispatch({
    recoverySeeds:()=>emergency.recoverySeeds(),
    createWorker:()=>new Worker(new URL('./worker.js',import.meta.url),{type:'module'}),
    idleHost:{win:window,profile:workerProfile,overrides:workerConfig.overrides,revision:workerConfig.revision,mobile:(navigator.hardwareConcurrency||4)<=4||!!window.matchMedia?.('(pointer: coarse)').matches},
    onStatus:s=>{
      if(lastStatus&&Object.keys(s).length===Object.keys(lastStatus).length&&Object.keys(s).every(key=>Object.is(s[key],lastStatus[key])))return;
      lastStatus=s;notify(statusListeners);notifyHealthStatus();
    },
    onProjection:value=>{projection=value;notify(projectionListeners);},
    gapFactory:({count,firstSequence,lastSequence})=>makeReceipt({moduleId:'diagnostics',operation:'journal-delivery',stage:'diagnostics',
      outcome:'partial',reasonCodes:['OBS-04','OBS-05'],metrics:{droppedCount:count,firstDroppedSequence:firstSequence,lastDroppedSequence:lastSequence}}),
  });
  const roster=scopeRoster.getSnapshot();
  if(Object.keys(roster).length)dispatch.setRoster(roster);
  unsubscribeRoster=scopeRoster.subscribe(()=>dispatch?.setRoster(scopeRoster.getSnapshot()));
  ensureActivity();
  try{if(typeof BroadcastChannel!=='undefined')peerActivity=createPeerActivity({channel:new BroadcastChannel('nw-diagnostic-workload-v1'),onChange:s=>{peerWorkload=s;forwardWorkload();}});}catch{/* optional browser facility */}
  unsubscribeActivity=activity.subscribe(s=>{localWorkload=s;peerActivity?.update(s);forwardWorkload();});
  return dispatch;
}
export function submitReceipt(event) {
  try{const priority=rememberFault(event);if(captureMode(event.moduleId)==='off'){
    if(['audit-detail','audit-detail-limit'].includes(event.operation))return;
    const {detail:_ignored,...live}=event;getDispatch()?.submit({...live,liveOnly:true,...(priority?{healthPriority:true}:{})});
  }else getDispatch()?.submit(priority?{...event,healthPriority:true}:event);}catch{/* telemetry is disposable */}
}
export const getDispatchStatus=()=>dispatch?.status()||lastStatus||{queued:0,inFlight:0,dropped:0,workerAvailable:false,failures:0};
export function flushReceipts(){try{dispatch?.flush();}catch{/* advisory */}}

export const getHealthProjection=()=>projection||(lastStatus?.workerUnsupported||lastStatus?.failures>0?emergency.snapshot():null);
const EMPTY_STATUS=Object.freeze({queued:0,inFlight:0,dropped:0,workerAvailable:false,failures:0,persistenceAvailable:null});
export const getDispatchSnapshot=()=>lastStatus||EMPTY_STATUS;
export function subscribeHealthStatus(listener){healthStatusListeners.add(listener);return()=>healthStatusListeners.delete(listener);}
export function subscribeDispatchStatus(listener){statusListeners.add(listener);return()=>statusListeners.delete(listener);}
export function subscribeCaptureMode(listener){captureListeners.add(listener);return()=>captureListeners.delete(listener);}
export function subscribeHealthProjection(listener){projectionListeners.add(listener);return()=>projectionListeners.delete(listener);}
export function refreshHealthProjection(){dispatch?.requestProjection();}

export function closeObservability(){if(captureExpiryTimer!==null)clearTimeout(captureExpiryTimer);captureExpiryTimer=null;try{unsubscribeRoster?.();unsubscribeActivity?.();detachActivity?.();peerActivity?.close();dispatch?.close();}catch{/* advisory */}dispatch=null;peerActivity=null;localWorkload=null;peerWorkload={peerBusy:false,peerNetwork:false,peerDiscovering:false};unsubscribeRoster=null;unsubscribeActivity=null;detachActivity=null;projection=null;lastStatus=null;emergency.clear();notify(projectionListeners);notify(statusListeners);notifyHealthStatus();}

// On-demand session, GitHub and read-only legacy inspection; available even when capture is off.
export function requestDiagnosticHistory(action,args={},options={}){const d=getDispatch();return d?d.requestHistory(action,args,options):Promise.reject(Error('WORKER_UNAVAILABLE'));}
