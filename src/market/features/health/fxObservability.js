import {beginOperation} from '../../../data/diagnosticsStore.js';
import {evaluateFxRateObservation} from '../macro/fxFreshness.js';
import {AUTOMATIC_FX_REFERENCE_PAIRS} from '../macro/fxMath.js';
const allowed=new Set([...AUTOMATIC_FX_REFERENCE_PAIRS.map(p=>p.join('/')),'OMR/INR']);
export function fxScope(base,quote){const key=base+'/'+quote;return allowed.has(key)?'FX:'+base+':'+quote:null;}
export function beginFxObservation(base,quote,cached=false){const scopeId=fxScope(base,quote);return scopeId?beginOperation({moduleId:'market',operation:cached?'fx-cache-output':'fx-reference',stage:cached?'storage':'acquisition',scopeId}):()=>null;}
export function fxOutputReceipt(value,{retained=false,now=Date.now()}={}){
 const classification=evaluateFxRateObservation(value,now);
 const valid=!!classification&&Number.isFinite(value?.rate)&&value.rate>0;
 if(!valid)return {outcome:'unknown',usable:null,reasonCodes:['DATA-13']};
 const historical=classification.isHistorical===true;
 const degraded=retained||classification.stale||value.recovered;
 return {outcome:historical||degraded?'partial':'success',usable:!historical,coverage:'full',
  delivery:retained||value.recovered?'retained':value.deliveryTier>1?'fallback':'primary',
  marketClockPolicy:value.referenceProvider==='ecb'?'ecb-day':'dated-fx',
  producerClockGranularity:'day',producerClockLabel:value.date,
  reasonCodes:historical?['FRESH-02']:classification.stale?['FRESH-03']:degraded?['REC-06']:[]};
}
