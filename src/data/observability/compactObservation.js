import {normalizeReceipt,timestamp} from './contracts.js';
// Only scalar, explicitly supported receipt fields cross the producer boundary.
// Capture time and sequence are assigned before queueing; caller-owned objects
// are never retained. Detailed audit rows retain the existing canonical path.
const scalarFields=['runId','traceId','spanId','parentSpanId','moduleId','operation','scopeId','stage','outcome','producerTimestamp','producerClockGranularity','producerClockLabel','marketClockPolicy','marketState','sourceObservedAt','nextExpectedAt','reportedFailures','startedAt','durationMs','payloadHash','configHash','policyVersion','providerId','usable','coverage','delivery'];
const metricFields=['inputCount','outputCount','rejectedCount','duplicateCount','expectedCount','checkedCount','durationMs','httpStatus','droppedCount','ageMs','bytes','attemptCount','warningCount','firstDroppedSequence','lastDroppedSequence','successfulCount','failedCount','skippedCount','normalizedCount','retiredCount','visibleCount','suppressedCount'];
const safeToken=/^[a-zA-Z0-9_.:-]{1,96}$/;
const clocks=new Set(['producerTimestamp','sourceObservedAt','nextExpectedAt','startedAt','producerClockLabel']);
const hashes=new Set(['payloadHash','configHash']);
function scalar(key,value){
 if(typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return value;
 if(typeof value!=='string')return undefined;
 if(clocks.has(key))return key==='producerClockLabel'?(value.length<=40&&/^[0-9T:.+Zz-]+$/.test(value)?value:undefined):(timestamp(value)??undefined);
 if(hashes.has(key))return /^[a-f0-9]{8,128}$/i.test(value)?value:undefined;
 return safeToken.test(value)?value:undefined;
}
export function snapshotObservation(raw,identity){
 const out={compactVersion:1,sessionId:identity.sessionId,eventId:identity.eventId,sequence:identity.sequence,observedAt:identity.observedAt};
 for(const key of scalarFields){const v=scalar(key,raw[key]);if(v!==undefined)out[key]=v;}
 if(Array.isArray(raw.reasonCodes)){
   const reasons=raw.reasonCodes.slice(0,16).filter(x=>typeof x==='string'&&safeToken.test(x));
   if(reasons.length)out.reasonCodes=reasons;
 }
 if(raw.metrics&&typeof raw.metrics==='object'){
   const metrics={};for(const key of metricFields){const value=raw.metrics[key];if(typeof value==='number'&&Number.isFinite(value)&&value>=0)metrics[key]=value;}
   if(Object.keys(metrics).length)out.metrics=metrics;
 }
 return out;
}
export function expandObservation(event){
 return event?.compactVersion===1?normalizeReceipt(event,event):event;
}
