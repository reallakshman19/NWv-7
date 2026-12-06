import {recordOperation} from '../diagnosticsStore.js';
import {resultTrace} from './resultTrace.js';
import {newId} from './contracts.js';
// The context's actual committed forecast is the consumer output. Acquisition
// failures remain independent; no manufactured timestamp or raw city name.
export function weatherDeliveryReceipt(value){
 const usable=!!value?.current,retained=usable&&(value.isStale===true||['cache','stale-cache'].includes(value.sourceMode));
 return {outcome:usable?retained?'partial':'success':'failed',usable,
  delivery:retained?'retained':value?.sourceMode==='live'?'primary':'unknown',
  producerTimestamp:value?.producerTimestamp??null,reasonCodes:usable?retained?['REC-06']:[]:['DATA-01']};
}
export function publishWeatherDelivery(scopeId,value){
 if(!scopeId)return;
 try{const spanId=newId('weather-delivery');recordOperation({moduleId:'weather',operation:'city-delivery',stage:'render',scopeId,spanId,traceId:spanId,runId:spanId,...resultTrace(value),...weatherDeliveryReceipt(value)});}catch{/* advisory */}
}
