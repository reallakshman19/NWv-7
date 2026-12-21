import {validDay} from '../history/historyQuality.js';
export function normalizeResearchAction(raw,listing){
  if(!raw||raw.identity!==listing.id||!['BONUS','SPLIT'].includes(raw.type)||!validDay(raw.date)||
    !listing.bars.some(b=>b.date===raw.date)||!listing.bars.some(b=>b.date<raw.date)||
    ![raw.numerator,raw.denominator].every(x=>Number.isSafeInteger(Number(x))&&Number(x)>0)||
    typeof raw.reference!=='string'||!raw.reference.trim()||raw.reference.length>1000)
    throw new Error('Action requires exact listing, observed effective date with prior observation, positive integer ratio and source reference');
  return {identity:listing.id,type:raw.type,date:raw.date,numerator:Number(raw.numerator),denominator:Number(raw.denominator),reference:raw.reference.trim()};
}
export function adjustResearchHistory(listing,rawActions){
  const actions=rawActions.map(a=>normalizeResearchAction(a,listing)).sort((a,b)=>a.date.localeCompare(b.date));
  if(new Set(actions.map(a=>a.date)).size!==actions.length)throw new Error('Multiple actions on the same date require a reconciled single ratio');
  // No missing effective-date observations, no dividend adjustments and no
  // rewriting the original reported previous close/volume.
  return listing.bars.map(b=>{
    const factor=actions.filter(a=>a.date>b.date).reduce((f,a)=>f*(a.numerator/a.denominator+(a.type==='BONUS'?1:0)),1);
    if(!Number.isFinite(factor)||factor<=0)throw new Error('Adjustment factor outside numeric range');
    const adjusted={...b,adjustmentFactor:factor,previousClose:b.previousClose,rawVolume:b.volume,volume:b.volume===null?null:b.volume*factor};
    for(const k of ['open','high','low','close'])adjusted[k]=b[k]/factor;
    if(![adjusted.open,adjusted.high,adjusted.low,adjusted.close].every(x=>Number.isFinite(x)&&x>0)||adjusted.volume!==null&&!Number.isFinite(adjusted.volume))throw new Error('Adjusted observation outside numeric range');
    return adjusted;
  });
}
