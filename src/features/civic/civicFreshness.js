const MIN=60_000;
const timestamp=(n,now=Infinity)=>Number.isFinite(n)&&n>0&&n<=now+5*MIN?n:null;
const checkedStates=new Set(['available','empty','unavailable']);
export function normalizeSourceStatus(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};
 return Object.fromEntries(Object.entries(raw).slice(0,100).map(([id,r])=>{
  const state=checkedStates.has(r?.state)?r.state:'unchecked';
  return [id,{
   name:typeof r?.name==='string'&&r.name?r.name.slice(0,90):id,
   state,checkedAt:timestamp(r?.checkedAt),lastSuccessAt:timestamp(r?.lastSuccessAt),
   refreshMinutes:Number.isFinite(r?.refreshMinutes)?Math.min(120,Math.max(30,r.refreshMinutes)):60,
   nextExpectedAt:timestamp(r?.nextExpectedAt),
   failures:Number.isInteger(r?.failures)&&r.failures>=0?Math.min(10000,r.failures):null,
   documents:Number.isInteger(r?.documents)&&r.documents>=0?r.documents:null,
  }];
 }));
}
export function civicFreshness(city,result,now,loading){
 const snapshot=result.snapshot;
 const sources=Object.entries(snapshot?.sourceStatus||{}).map(([id,source])=>{
  const lastChecked=timestamp(source.checkedAt,now);
  const age=lastChecked===null?Infinity:Math.max(0,now-lastChecked);
  const stale=age>Math.max(90,source.refreshMinutes*2)*MIN;
  const state=source.state==='unavailable'?'unavailable':!lastChecked||source.state==='unchecked'?'unchecked':stale?'stale':source.state;
  return {id,...source,state};
 });
 const recent=sources.filter(s=>s.state==='available'||s.state==='empty').length;
 const publishedAt=timestamp(snapshot?.fetchedAt,now);
 let status='unconfirmed';
 if(!snapshot)status=loading?'checking':'unconfirmed';
 else if(recent&&recent===sources.length&&!result.error)status='checked';
 else if(recent&&!result.error)status='partial';
 else if(sources.some(s=>s.lastSuccessAt)||publishedAt)status='earlier';
 return {id:city.id,name:city.name,timezone:city.timezone,status,loading,publishedAt,recent,sources};
}
