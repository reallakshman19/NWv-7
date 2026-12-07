import {recordObservation} from '../diagnosticsStore.js';
import {resultTrace,inheritResultTrace} from './resultTrace.js';
import {weatherDiagnosticScope} from './weatherScope.js';
import {newId} from './contracts.js';
// The context's actual committed forecast is the consumer output. Acquisition
// failures remain independent; no manufactured timestamp or raw city name.
export function weatherDeliveryReceipt(value){
 const usable=!!value?.current,retained=usable&&(value.isStale===true||['cache','stale-cache'].includes(value.sourceMode));
 return {outcome:usable?retained?'partial':'success':'failed',usable,
  delivery:retained?'retained':value?.sourceMode==='live'?'primary':'unknown',
  producerTimestamp:value?.producerTimestamp??null,reasonCodes:usable?retained?['REC-06']:[]:['DATA-01']};
}
export function retainedWeatherDelivery(existing){
 const value={...existing,sourceMode:'cache',isStale:true};
 try{inheritResultTrace(value,existing);}catch{/* advisory */}
 return value;
}
export function publishWeatherDelivery(city,value){
 try{const scopeId=weatherDiagnosticScope(city);if(!scopeId)return;const spanId=newId('weather-delivery');recordObservation({moduleId:'weather',operation:'city-delivery',stage:'render',scopeId,spanId,traceId:spanId,runId:spanId,...resultTrace(value),...weatherDeliveryReceipt(value)});}catch{/* advisory */}
}
