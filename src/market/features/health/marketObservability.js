import {recordObservation} from '../../../data/diagnosticsStore.js';
import {safeId,newId} from '../../../data/observability/contracts.js';
import {httpReceipt} from '../../../data/observability/providerReceipt.js';
import {getMarketSource} from '../../registry/sourceRegistry.js';
// Consume the existing validated Market receipt; never reproduce the pricing
// or licensing engine. Historical, unverified and no-results remain distinct.
export function marketReceiptObservation(r){
 const id=safeId(r?.sourceId,null);
 if(!id||!r?.checkedAt)return null;
 const failure=['FAILED','BLOCKED'].includes(r.state);
 const valid=['READY','HISTORICAL','NO_RESULTS'].includes(r.state)&&r.validity==='VALID';
 const http=Number.isInteger(r.transportStatus)?r.transportStatus:null;
 const reasons=failure?(http?httpReceipt(http).reasonCodes:['FEED-09']):r.state==='HISTORICAL'?['FRESH-11']:r.state==='UNVERIFIED'?['DATA-13']:r.state==='NO_RESULTS'?['DATA-14']:[];
 return {moduleId:'market',operation:'market-source-receipt',stage:'acquisition',providerId:id,
  outcome:failure?'failed':valid?(r.state==='NO_RESULTS'?'empty':'success'):'unknown',
  usable:failure?false:valid?true:null,sourceObservedAt:r.checkedAt,
  producerTimestamp:r.providerClockGranularity==='instant'?r.providerAsOf:null,
  producerClockGranularity:r.providerClockGranularity,producerClockLabel:r.providerAsOf,
  reasonCodes:reasons,metrics:{httpStatus:http},marketState:r.state};
}
export function publishMarketReceipt(r){
 try{const receipt=marketReceiptObservation(r);if(receipt){const spanId=newId('market');recordObservation({...receipt,spanId,traceId:spanId,runId:spanId});}}catch{/* non-blocking */}
}

export function publishMarketReceiptStorage(ok){try{const spanId=newId('market-storage');recordObservation({moduleId:'market',operation:'market-receipt-storage',stage:'storage',spanId,traceId:spanId,runId:spanId,outcome:ok?'success':'failed',usable:ok,reasonCodes:ok?[]:['STORE-04']});}catch{/* advisory */}}
export function publishRejectedMarketReceipt(record){try{const id=safeId(record?.sourceId,null);if(!id||!getMarketSource(id))return;const spanId=newId('market-rejected');recordObservation({moduleId:'market',operation:'market-source-receipt',stage:'acquisition',providerId:id,spanId,traceId:spanId,runId:spanId,outcome:'unknown',reasonCodes:['DATA-03']});}catch{/* advisory */}}
