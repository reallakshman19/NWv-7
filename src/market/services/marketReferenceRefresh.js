import { fundStore } from '../features/funds/fundStore.js';
import { macroStore } from '../features/macro/macroStore.js';
import { AUTOMATIC_FX_REFERENCE_PAIRS } from '../features/macro/fxMath.js';
import { describeFundNav } from '../contracts/observationDisplay.js';

const pending=new Map();
function lastWeekday(now) {
  const date=new Date(now+19800000);
  do { date.setUTCDate(date.getUTCDate()-1); } while ([0,6].includes(date.getUTCDay()));
  return date.toISOString().slice(0,10);
}
export function describeReferenceRefresh({key,type,value,error,checkedAt,now=Date.now()}) {
  const date=value?.date??null;
  const retained=Boolean(value && (error || value.delivery==='cache' || value.recovered));
  const dated=Boolean(date && (type==='NAV'?date<lastWeekday(now):value.missedExpectedFixings>0 || value.freshness==='EXPIRED' || value.stale));
  return {key,type,date,source:value?.deliverySource??value?.receipt?.sourceId??(value?.referenceProvider==='ecb'?'ECB-derived (prior delivery not recorded)':null),
    checkedAt,observationCheckedAt:value?.receipt?.checkedAt??value?.checkedAt??null,
    state:!value?'UNAVAILABLE':retained?'RETAINED':dated?'DATED':'REPORTED',
    reason:error?.message??value?.warning??(dated?'Older than expected weekday reference; check exchange/holiday calendar.':null)};
}
async function run({includeFunds,includeFx}) {
  const startedAt=new Date().toISOString(), rows=[];
  const funds=includeFunds?[...fundStore.getSnapshot().savedCodes]:[];
  const fx=includeFx?[...AUTOMATIC_FX_REFERENCE_PAIRS]:[];
  // Stores already coalesce individual requests, protect provider cooldown,
  // enforce source identity/date and persist last verified readings. Do not
  // introduce a second price cache that could outlive their retention policy.
  const fundJob=(async()=>{
    if (!funds.length) return;
    let cooldown=false;
    for (const code of funds) {
      let error, attemptedAt=null;
      if(cooldown)error=new Error('Not checked: provider rate limit; prior observation only');
      else {
        attemptedAt=new Date().toISOString();
        try {await fundStore.fetchSchemeNav(code,{force:true});}
        catch(e){error=e;cooldown=e?.status===429;}
      }
      const state=fundStore.getSnapshot().navByCode[code];
      const nav=fundStore.newestKnownNav(code);
      const display=describeFundNav(code,nav,state?.status);
      rows.push(describeReferenceRefresh({key:'FUND:'+code,type:'NAV',value:display.value==null?null:nav,
        error,checkedAt:attemptedAt}));
    }
  })();
  const fxJob=Promise.all(fx.map(async ([base,quote])=>{
    const key=base+'/'+quote;
    let error;
    try{await macroStore.fetchRate(base,quote,{force:true});}catch(e){error=e;}
    const value=macroStore.getSnapshot().ratesByPair[key]?.value;
    rows.push(describeReferenceRefresh({key,type:'FX_REFERENCE',value,error,checkedAt:new Date().toISOString()}));
  }));
  await Promise.allSettled([fundJob,fxJob]);
  return {startedAt,finishedAt:new Date().toISOString(),rows:rows.sort((a,b)=>a.key.localeCompare(b.key)),expected:funds.length+fx.length};
}
export function refreshMarketReferences(options={includeFunds:true,includeFx:true}) {
  const key=JSON.stringify([Boolean(options.includeFunds),Boolean(options.includeFx)]);
  if(pending.has(key))return pending.get(key);
  const job=run(options).finally(()=>pending.delete(key));
  pending.set(key,job);
  return job;
}
export function summarizeMarketReferenceRefresh(result) {
  const counts={REPORTED:0,DATED:0,RETAINED:0,UNAVAILABLE:0};
  for(const row of result.rows)counts[row.state]++;
  const missing=Math.max(0,result.expected-result.rows.length);
  return `${counts.REPORTED} reported · ${counts.DATED} older dated · ${counts.RETAINED} retained · ${counts.UNAVAILABLE+missing} unavailable. No native live equity quote feed.`;
}
