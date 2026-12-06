import {recordOperation,beginOperation} from '../diagnosticsStore.js';
import {newId} from './contracts.js';
// Explicit operation classes, not generic storage keys or personal values.
// Repeat successful synchronous reads are coalesced; failure/recovery transitions
// always emit. No data bytes, item counts, names, dates or error text.
const latest=new Map();
export function observeLocalOperation(moduleId,operation,ok,code,{coalesce=false}={}){
 try{
  const key=moduleId+'|'+operation,now=Date.now(),old=latest.get(key);
  if(coalesce&&old?.ok===ok&&old?.code===code&&now-old.at<60000)return;
  latest.set(key,{ok,code,at:now});
  const spanId=newId('local');
  recordOperation({moduleId,operation,stage:'storage',spanId,traceId:spanId,runId:spanId,outcome:ok?'success':'failed',usable:ok,reasonCodes:ok?[]:[code]});
 }catch{/* advisory */}
}
const writeKeys=Object.freeze({
 'dailyEventAI_settings':['settings','preferences-write','STORE-03'],
 'upAhead_planner':['planner','plan-write','STORE-03'],
 'upAhead_blacklist':['planner','blacklist-write','STORE-03'],
 'upAhead_planner_removed_v1':['planner','removal-ledger-write','STORE-03'],
 'nw7.following.notice.v1':['following','notice-ledger-write','STORE-03'],
});
export function observeStorageWrite(key,ok){
 const known=Object.hasOwn(writeKeys,key)?writeKeys[key]:null;
 if(known)observeLocalOperation(...known.slice(0,2),ok,known[2]);
}
export function refreshLaneReceipt(state){
 if(['updated','unchanged'].includes(state))return {outcome:'success',usable:true};
 if(state==='retained')return {outcome:'partial',usable:true,delivery:'retained',reasonCodes:['REC-06']};
 if(state==='unavailable')return {outcome:'failed',usable:false,reasonCodes:['DATA-01']};
 return {outcome:'unknown',usable:null,reasonCodes:['DATA-13']};
}
export function refreshAggregateReceipt(lanes){
 const states=Object.values(lanes||{}),success=states.filter(s=>['updated','unchanged'].includes(s)).length,
 retained=states.filter(s=>s==='retained').length,failed=states.filter(s=>s==='unavailable').length;
 const unknown=states.length-success-retained-failed;
 return {outcome:states.length&&success===states.length?'success':success||retained?'partial':states.length&&failed===states.length?'failed':'unknown',
  usable:success||retained?true:states.length&&failed===states.length?false:null,
  coverage:states.length&&success===states.length?'full':success||retained?'partial':failed===states.length&&states.length?'none':'unknown',
  reasonCodes:failed===states.length&&states.length?['DATA-01']:failed||retained?['DATA-06']:unknown?['DATA-13']:[],
  metrics:{expectedCount:states.length,successfulCount:success,failedCount:failed,skippedCount:unknown}};
}
