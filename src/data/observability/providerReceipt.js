import {beginOperation} from '../diagnosticsStore.js';
import {MODULE_IDS} from './policies.js';
const modules=new Set(MODULE_IDS);
// Use only explicit registered module identifiers; never derive identity from URLs,
// coordinates, private search queries, response body or exception text.
export function beginProviderAttempt({moduleId,providerId='json-endpoint',scopeId='default',operation='provider-transport',traceId,runId,parentSpanId}={}){
  if(!modules.has(moduleId))return()=>null;
  return beginOperation({moduleId,providerId,scopeId,operation,stage:'acquisition',traceId,runId,parentSpanId});
}
export function httpReceipt(status){
  const reason=status===401?'FEED-06':status===403?'FEED-07':status===429?'FEED-08':status>=500?'FEED-04':status===410?'FEED-17':status===404?'FEED-18':'FEED-09';
  return {outcome:'failed',usable:false,reasonCodes:[reason],metrics:{httpStatus:status}};
}
export function exceptionReceipt(error,signal){
  const name=signal?.reason?.name||error?.name;
  if(name==='TimeoutError')return {outcome:'failed',usable:false,reasonCodes:['FEED-10']};
  if(signal?.aborted||name==='AbortError')return {outcome:'cancelled',reasonCodes:['APP-11']};
  return {outcome:'failed',usable:false,reasonCodes:[name==='SyntaxError'?'DATA-03':'FEED-09']};
}
