import {beginOperation} from '../diagnosticsStore.js';
import {beginProviderAttempt,exceptionReceipt,httpReceipt} from './providerReceipt.js';
import {modelPayloadReceipt} from './weatherReceipt.js';
import {linkResult} from './resultTrace.js';
// Both receipt construction and publication are advisory. Crucially, callbacks
// must not contain the production fetch, normalization, or cache write.
const noop=()=>null;
export function observeWeather(callback){try{return callback();}catch{return null;}}
export function beginWeatherObservation(scopeId,raw,provider=false){
 if(!scopeId)return noop;
 const finish=observeWeather(()=> (provider?beginProviderAttempt:beginOperation)({...raw,moduleId:'weather',scopeId}));
 if(typeof finish!=='function')return noop;
 const safe=build=>observeWeather(()=>finish(typeof build==='function'?build():build));
 return Object.assign(safe,{spanId:finish.spanId,traceId:finish.traceId,runId:finish.runId});
}
export function observeWeatherModel(finish,data,status){
 finish(()=>({...modelPayloadReceipt(data),metrics:{httpStatus:status}}));
}
export function observeWeatherHTTP(finish,status){finish(()=>httpReceipt(status));}
export function observeWeatherError(finish,error,signal){finish(()=>exceptionReceipt(error,signal));}
export function observeWeatherCoverage(scopeId,parent,names,modelData){
 if(!scopeId)return;
 observeWeather(()=>{
  const results=names.map(name=>modelPayloadReceipt(modelData[name]));
  const complete=results.filter(row=>row.coverage==='full').length;
  const usable=results.filter(row=>row.usable).length;
  const coverage=complete===names.length?'full':usable?'partial':'none';
  const finish=beginWeatherObservation(scopeId,{operation:'model-coverage',stage:'normalization',traceId:parent?.traceId,runId:parent?.runId,parentSpanId:parent?.spanId});
  finish({outcome:coverage==='full'?'success':coverage==='partial'?'partial':'failed',usable:usable>0,coverage,reasonCodes:coverage==='full'?[]:coverage==='none'?['FEED-02']:['DATA-06'],metrics:{expectedCount:names.length,successfulCount:usable,failedCount:names.length-usable}});
 });
}
export function observeWeatherResult(finish,result){
 finish(()=>{const usable=!!result?.current,stale=result?.isStale===true;return {outcome:usable?(stale?'partial':'success'):'failed',usable,producerTimestamp:result?.producerTimestamp??null,delivery:stale?'retained':result?.sourceMode==='cache'?'cache':result?.sourceMode==='live'?'primary':'unknown',reasonCodes:!usable?['DATA-01']:stale?['REC-06']:[]};});
 observeWeather(()=>linkResult(result,finish));
 return result;
}
