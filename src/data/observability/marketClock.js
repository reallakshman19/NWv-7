// The existing dated-reference eligibility policy is authoritative. Reuse it
// in the diagnostic worker, without any quote request or calendar duplication.
import {evaluateEcbFxObservation,evaluateFxObservation} from '../../market/features/macro/fxFreshness.js';
export function evaluateMarketClock(kind,label,now){
 if(!['ecb-day','dated-fx'].includes(kind))return null;
 if(!label)return {severity:'unknown',condition:'FRESH-10',freshness:'unknown'};
 const value=kind==='ecb-day'?evaluateEcbFxObservation(label,now):evaluateFxObservation(label,now);
 if(!value)return {severity:'unknown',condition:'FRESH-09',freshness:'unknown'};
 if(value.freshness==='EXPIRED')return {severity:'major',condition:'FRESH-02',freshness:'expired',missedExpectedFixings:value.missedExpectedFixings??null};
 if(value.freshness==='DATED_WARNING')return {severity:'degraded',condition:'FRESH-03',freshness:'stale',missedExpectedFixings:value.missedExpectedFixings??null};
 return {severity:'healthy',condition:'FRESH-13',freshness:'current',missedExpectedFixings:value.missedExpectedFixings??null};
}
