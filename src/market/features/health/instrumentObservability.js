import {beginOperation,recordObservation} from '../../../data/diagnosticsStore.js';
import {newId} from '../../../data/observability/contracts.js';
import {setScopeLabel} from '../../../data/observability/scopeLabels.js';
import {canonicalFundCode,parseInstrumentKey} from '../../contracts/instrumentIdentity.js';
import {describeFundNav} from '../../contracts/observationDisplay.js';
import {validateSourceReceipt} from '../../contracts/sourceReceipt.js';
// Private saved instruments and selections never become journal identifiers.
// Session-local bounded identities, no portfolio values, holdings or raw IDs.
const ids=new Map();
function anonymous(kind,key){
 if(!key)return null;
 try{
 const identity=kind+':'+key;
 if(!ids.has(identity)&&ids.size<128)ids.set(identity,newId('custom-'+kind));
 return ids.get(identity)||null;
 }catch{return null;}
}
export const fundScope=(code,history=false)=>{const canonical=canonicalFundCode(code),id=anonymous('fund',canonical),scope=id?(history?id+'-history':id):null;if(scope)setScopeLabel('market',scope,'Fund '+canonical+(history?' · history':''));return scope;};
export const equityScope=key=>{const parsed=parseInstrumentKey(key),id=anonymous('equity',parsed?.key);if(id)setScopeLabel('market',id,parsed.key);return id;};
export function fundNavReceipt(code,value,status,now=Date.now()){
 const display=describeFundNav(code,value,status);
 const valid=display.value!==null&&value?.receipt?.sourceId==='mfapi'&&validateSourceReceipt(value.receipt).ok&&value.receipt.providerAsOf===display.date&&matchesFundReceipt(code,value.receipt);
 const failed=['error','cooldown'].includes(status);
 if(!valid)return {outcome:failed?'failed':'unknown',usable:failed?false:null,reasonCodes:[failed?(status==='cooldown'?'FEED-06':'FEED-09'):'DATA-13']};
 const today=new Date(now+19800000).toISOString().slice(0,10);
 const oldest=new Date(now-7*86400000+19800000).toISOString().slice(0,10);
 const expired=display.date<oldest,invalid=display.date>today;
 if(invalid)return {outcome:'unknown',usable:null,reasonCodes:['FRESH-09']};
 // Seven-day retention is existing store policy, not a guessed NAV calendar.
 // A prior-day NAV may be the latest reported value (weekends/holidays).
 return {outcome:expired||failed||display.retained?'partial':display.date===today?'success':'unknown',usable:!expired,coverage:'full',delivery:failed||display.retained?'retained':value.deliveryTier>1?'fallback':'primary',producerClockGranularity:'day',producerClockLabel:display.date,producerTimestamp:Date.parse(display.date+'T00:00:00+05:30'),reasonCodes:expired?['FRESH-02']:failed||display.retained?['REC-06']:display.date!==today?['FRESH-11']:[]};
}
function matchesFundReceipt(code,receipt){try{const path=new URL(receipt.originalUrl).pathname,expected='/mf/'+canonicalFundCode(code);return path===expected||path===expected+'/latest';}catch{return false;}}
export function fundHistoryReceipt(code,value,failed=false){
 const valid=canonicalFundCode(value?.schemeCode)===canonicalFundCode(code)&&Array.isArray(value?.observations)&&value.observations.length>0&&value?.delivery!=='imported'&&value?.receipt?.state==='HISTORICAL'&&value.receipt.sourceId==='mfapi'&&validateSourceReceipt(value.receipt).ok&&matchesFundReceipt(code,value.receipt)&&value.latestDate===value.receipt.providerAsOf;
 return {outcome:failed?'failed':valid?'success':'unknown',usable:failed?false:valid?true:null,coverage:valid?'full':'unknown',producerClockGranularity:'day',producerClockLabel:valid?value.receipt.providerAsOf:null,reasonCodes:failed?['FEED-09']:valid?['FRESH-11']:['DATA-13']};
}
export function beginInstrument(scopeId,operation){
 try{
  if(!scopeId)return ()=>{};
  const finish=beginOperation({moduleId:'market',operation,scopeId,stage:'acquisition'});
  return build=>{try{finish(typeof build==='function'?build():build);}catch{/* advisory */}};
 }catch{return ()=>{};}
}
export function quoteObservationReceipt(observation){
 if(!observation||!Number.isFinite(observation.value)||!observation.observedAt)return {outcome:'unknown',usable:null,reasonCodes:['DATA-13']};
 const stale=/stale|\d+ days old/i.test(observation.status||'');
 const cached=/cached/i.test(observation.status||'');
 return {outcome:stale||cached?'partial':'success',usable:true,coverage:'full',producerTimestamp:observation.observedAt,delivery:stale||cached?'retained':'primary',reasonCodes:stale?['FRESH-07']:cached?['REC-06']:[]};
}
export function publishInstrumentView(scopeId,operation,build){
 try{
  if(!scopeId)return;
  const spanId=newId('instrument-view');
  recordObservation({moduleId:'market',operation,scopeId,stage:'render',spanId,traceId:spanId,runId:spanId,...build()});
 }catch{/* advisory */}
}
