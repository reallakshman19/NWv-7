// In-process identity of actual result objects, including frozen envelopes.
// No payload scans, no private cache key, no guessed joins by timestamp/hash.
// Consumers explicitly carry provenance across a known projection boundary.
const links=new WeakMap();
export function linkResult(result,span){
 if(!result||typeof result!=='object'||!span?.traceId||!span?.spanId)return result;
 links.set(result,{traceId:span.traceId,runId:span.runId||span.traceId,parentSpanId:span.spanId});return result;
}
export function resultTrace(result){return result&&typeof result==='object'?links.get(result)||null:null;}
export function inheritResultTrace(target,source){
 const link=resultTrace(source);
 if(target&&typeof target==='object'&&link)links.set(target,link);
 return target;
}
