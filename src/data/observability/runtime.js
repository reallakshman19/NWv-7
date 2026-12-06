import {newId,normalizeReceipt} from './contracts.js';
import {createDispatch} from './dispatch.js';
import {createActivityCoordinator,attachBrowserActivity} from './activityCoordinator.js';
// Only canonical receipts use this path. Legacy diagnostic details are never
// persisted automatically because they may contain arbitrary private values.
const sessionId=newId('session');
let seq=0,dispatch=null,mode='summary',lastStatus=null,projection=null;
const projectionListeners=new Set();
const buildSha=import.meta.env?.VITE_BUILD_SHA||null;
const moduleModes=new Map();
const FULL_TRACE_MS=30*60000;
const activity=createActivityCoordinator();
let detachActivity=null,unsubscribeActivity=null;
export function beginProductionActivity(id,stage){try{return activity.begin(id,stage);}catch{return()=>{};}}
export const getWorkloadStatus=()=>activity.snapshot();
export function setCaptureMode(value,moduleId=null){
  const next=['off','summary','detailed','full'].includes(value)?value:'summary';
  if(moduleId)moduleModes.set(moduleId,{mode:next,expiresAt:next==='full'?Date.now()+FULL_TRACE_MS:null});else {mode=next;globalFullUntil=next==='full'?Date.now()+FULL_TRACE_MS:null;}
}
let globalFullUntil=null;
export function captureMode(moduleId){
 if(mode==='off')return 'off';
 if(mode==='full'&&Date.now()>=globalFullUntil){mode='summary';globalFullUntil=null;}
 const override=moduleModes.get(moduleId);
 if(override?.expiresAt&&Date.now()>=override.expiresAt){moduleModes.delete(moduleId);return mode;}
 return override?.mode||mode;
}
export function makeReceipt(raw) {
  return normalizeReceipt(raw,{sessionId,sequence:++seq,eventId:sessionId+'-'+seq,observedAt:Date.now(),buildSha});
}
function getDispatch(){
  if(dispatch)return dispatch;
  if(typeof window==='undefined'||typeof Worker==='undefined')return null;
  dispatch=createDispatch({
    createWorker:()=>new Worker(new URL('./worker.js',import.meta.url),{type:'module'}),
    onStatus:s=>{lastStatus=s;},
    onProjection:value=>{projection=value;for(const listener of projectionListeners){try{listener();}catch{/* advisory */}}},
    gapFactory:({count,firstSequence,lastSequence})=>makeReceipt({moduleId:'diagnostics',operation:'journal-delivery',stage:'diagnostics',
      outcome:'partial',reasonCodes:['OBS-04','OBS-05'],metrics:{droppedCount:count,firstDroppedSequence:firstSequence,lastDroppedSequence:lastSequence}}),
  });
  try{detachActivity=attachBrowserActivity(activity);}catch{/* unsupported browser observer */}
  unsubscribeActivity=activity.subscribe(s=>dispatch?.setWorkload(s));
  return dispatch;
}
export function submitReceipt(event) {
  try{if(captureMode(event.moduleId)!=='off')getDispatch()?.submit(event);}catch{/* telemetry is disposable */}
}
export const getDispatchStatus=()=>dispatch?.status()||lastStatus||{queued:0,inFlight:0,dropped:0,workerAvailable:false,failures:0};
export function flushReceipts(){try{dispatch?.flush();}catch{/* advisory */}}

export const getHealthProjection=()=>projection;
export function subscribeHealthProjection(listener){projectionListeners.add(listener);return()=>projectionListeners.delete(listener);}
export function refreshHealthProjection(){dispatch?.requestProjection();}

export function closeObservability(){try{unsubscribeActivity?.();detachActivity?.();dispatch?.close();}catch{/* advisory */}dispatch=null;unsubscribeActivity=null;detachActivity=null;projection=null;lastStatus=null;}

// On-demand local history inspection; available even when capture is off.
export function requestDiagnosticHistory(action,args={}){const d=getDispatch();return d?d.requestHistory(action,args):Promise.reject(Error('WORKER_UNAVAILABLE'));}
