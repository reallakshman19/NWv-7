import {makeReceipt,submitReceipt,submitObservation,captureMode,beginProductionActivity} from './observability/runtime.js';
import {newId} from './observability/contracts.js';

const MAX_DIAGNOSTICS = 500;
const ring = new Array(MAX_DIAGNOSTICS);
let offset=0,count=0;
const listeners=new Set(),batchedListeners=new Set();
let notificationPending=false;
function emit() {
  // Keep the legacy synchronous subscription contract; avoid copying when
  // nobody is listening. New UI uses bounded batched notifications.
  if(listeners.size) {
    const snapshot=listDiagnostics();
    for(const listener of listeners){try{listener(snapshot);}catch{/* advisory */}}
  }
  if(batchedListeners.size&&!notificationPending){
    notificationPending=true;
    setTimeout(()=>{notificationPending=false;if(!batchedListeners.size)return;
      const snapshot=listDiagnostics();
      for(const listener of batchedListeners){try{listener(snapshot);}catch{/* advisory */}}
    },250);
  }
}
function push(event){
  ring[(offset+count)%MAX_DIAGNOSTICS]=event;
  if(count<MAX_DIAGNOSTICS)count++;else offset=(offset+1)%MAX_DIAGNOSTICS;
  emit();
}
export function recordDiagnostic(event = {}) {
  const normalized = {
    id: event.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    ts: event.ts || Date.now(),
    severity: event.severity || 'info',
    datasetId: event.datasetId || 'unknown',
    event: event.event || 'diagnostic',
    message: event.message || '',
    details: event.details || null,
  };
  push(normalized);
  return normalized;
}
export function listDiagnostics(){return Array.from({length:count},(_,i)=>ring[(offset+i)%MAX_DIAGNOSTICS]);}
export function clearDiagnostics(){ring.fill(undefined);offset=0;count=0;emit();}
export function subscribeDiagnostics(listener,{batched=false}={}){
  if(typeof listener!=='function')return()=>{};
  const target=batched?batchedListeners:listeners;target.add(listener);return()=>target.delete(listener);
}
export function __getMaxDiagnosticsForTest(){return MAX_DIAGNOSTICS;}

// Canonical production receipts use the same public diagnostic service,
// without pushing high-volume trace events through legacy React subscribers.
// Use only when no receipt return value is needed.
export function recordObservation(raw){submitObservation(raw);}
export function recordOperation(raw){
  try {
    if(captureMode(raw.moduleId)==='off')return null;
    const event=makeReceipt(raw);submitReceipt(event);return event;
  } catch {return null;}
}
export function beginOperation(raw){
  try{
    const spanId=newId('span'),traceId=raw.traceId||spanId,runId=raw.runId||traceId;
    const release=beginProductionActivity(spanId,raw.stage);
    if(captureMode(raw.moduleId)==='off'){
      const finish=()=>{release();return null;};finish.traceId=traceId;finish.runId=runId;finish.spanId=spanId;return finish;
    }
    const startedAt=Date.now(),startPerf=globalThis.performance?.now?.()??null;
    const base={...raw,spanId,traceId,runId,startedAt};
    recordOperation({...base,outcome:'started'});
    let closed=false;
    const finish=(result={})=>{
      if(closed)return null;closed=true;release();
      const durationMs=startPerf===null?Date.now()-startedAt:globalThis.performance.now()-startPerf;
      return recordOperation({...base,...result,spanId,traceId,runId,startedAt,durationMs});
    };
    finish.traceId=traceId;finish.runId=runId;finish.spanId=spanId;
    return finish;
  }catch{return()=>null;}
}
