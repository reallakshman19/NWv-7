import {healthVisibility} from '../../data/observability/visibilityPreference.js';
import {useContext,useEffect,useRef,useSyncExternalStore} from 'react';
import {UNSAFE_LocationContext} from 'react-router-dom';
import {captureMode,subscribeCaptureMode} from '../../data/observability/runtime.js';
import {recordObservation} from '../../data/diagnosticsStore.js';
import {newId} from '../../data/observability/contracts.js';
import {routeHealthId} from '../../data/observability/healthView.js';
import {PAGE_DEPENDENCIES} from '../../data/observability/policies.js';
import {envelopeReceipt} from '../../data/observability/envelopeReceipt.js';

// Only callbacks for mounted UI. No second diagnostic store, scores or history.
const actions=new Map(),listeners=new Set();
let snapshot=Object.freeze([]);
function emit(){snapshot=Object.freeze([...actions.values()]);for(const fn of listeners){try{fn();}catch{/* advisory */}}}
export function registerPageAction(page,id,label,run){
 const key=page+'|'+id,entry={page,id,label,run};actions.set(key,entry);emit();
 return ()=>{if(actions.get(key)===entry){actions.delete(key);emit();}};
}
export function subscribePageActions(fn){listeners.add(fn);return()=>listeners.delete(fn);}
export function getPageActions(){return snapshot;}
export function useManagedHealth(){
 const location=useContext(UNSAFE_LocationContext);
 const mode=useSyncExternalStore(subscribeCaptureMode,()=>captureMode(),()=> 'off');
 const visible=useSyncExternalStore(healthVisibility.subscribe,healthVisibility.get,()=>true);
 return Boolean(location&&visible&&mode!=='off');
}
export function usePageHealthAction(id,label,run,enabled=true){
 const location=useContext(UNSAFE_LocationContext);
 const page=location?routeHealthId(location.location?.pathname):null;
 const latest=useRef(run);
 useEffect(()=>{latest.current=run;},[run]);
 useEffect(()=>page&&enabled?registerPageAction(page,id,label,()=>latest.current?.()):undefined,[page,id,label,enabled]);
}
const moduleByPage={main:'main',insight:'insight',weather:'weather',markets:'market','tech-social':'buzz','up-ahead':'upAhead','my-planner':'planner',following:'following',newspaper:'newspaper',settings:'settings',refresh:'refresh'};
function usePageModule(){const location=useContext(UNSAFE_LocationContext);return location?moduleByPage[routeHealthId(location.location?.pathname)]:null;}
export function usePageAuditReceipt(audit,enabled=true){
 const moduleId=usePageModule();
 const gates=Array.isArray(audit?.gates)?audit.gates:[];
 const failed=gates.filter(g=>g.status==='FAIL').length,warn=gates.filter(g=>g.status==='WARN').length,count=gates.length;
 useEffect(()=>{
  if(!enabled||!moduleId||!count)return;
  const id=newId('page-audit');
  recordObservation({moduleId,operation:'page-audit',stage:'ranking',runId:id,traceId:id,spanId:id,outcome:failed||warn?'partial':'success',usable:true,coverage:failed||warn?'partial':'full',reasonCodes:failed?['DATA-03']:warn?['DATA-06']:[],metrics:{checkedCount:count,warningCount:warn,failedCount:failed}});
 },[moduleId,count,warn,failed,enabled]);
}
export function usePageProjectionReceipt(envelope,state){
 const moduleId=usePageModule();
 const receipt=envelopeReceipt(envelope),stamp=receipt.producerTimestamp,delivery=receipt.delivery;
 const outcome=state==='error'?'failed':state==='degraded'?'partial':state==='ready'?'success':state==='empty'?'unknown':null;
 useEffect(()=>{
  if(!moduleId||!outcome)return;
  const id=newId('page-view');
  recordObservation({moduleId,operation:'page-projection',stage:'render',runId:id,traceId:id,spanId:id,outcome,usable:outcome==='failed'?false:outcome==='unknown'?null:true,coverage:outcome==='success'?'full':'unknown',delivery,producerTimestamp:stamp,reasonCodes:outcome==='failed'?['APP-05']:outcome==='partial'?['DATA-06']:[]});
 },[moduleId,outcome,stamp,delivery]);
}
export const pageHealthActionCoverage=Object.keys(PAGE_DEPENDENCIES);
