// Advisory in-memory observations; no acquisition, persistence or gating.
export const PAGE_ROUTES=Object.freeze({'/':'Main','/insight':'Insight','/up-ahead':'Up Ahead','/my-planner':'Planner','/markets':'Market','/weather':'Weather','/newspaper':'Newspaper','/tech-social':'Buzz','/following':'Following','/following/:topicId':'Topic Detail','/refresh':'Refresh','/settings':'Settings','/more':'More','/data-health':'Data Health'});
export const healthRoute=p=>Object.hasOwn(PAGE_ROUTES,p)?p:p.startsWith('/following/')?'/following/:topicId':p;
const states=['healthy','degraded','fault','unknown','updating','neutral'];
const short=v=>typeof v==='string'?v.slice(0,240):'';
export const check=(id,label,status,detail='')=>({id:short(id),label:short(label),status:states.includes(status)?status:'unknown',detail:short(detail)});
export function severity(checks=[]){const s=checks.map(c=>c.status).filter(x=>x!=='neutral');return ['fault','degraded','updating','unknown'].find(x=>s.includes(x))||(!s.length?'unknown':'healthy');}
export const auditChecks=a=>(a?.gates||[]).map(g=>check(g.id,g.label,({PASS:'healthy',WARN:'degraded',FAIL:'fault'})[g.status],g.detail));
export function envelopeChecks(e,loading=false,error=null){
 if(!e)return [check('acquisition','Acquisition',error?'fault':loading?'updating':'unknown')];
 const source=e.source||'unknown', f=e.freshness;
 const fallback=e.retainedLastKnownGood||['cache','seed'].includes(source)||e.data?.authority?.fallback===true||e.data?.summaries?.some?.(row=>['stale-fallback','live-fallback'].includes(row?.fetchDiagnostics?.servedFrom))||(source!=='snapshot'&&e.fallbackUsed===true);
 const stamp=e.data?.authority?.fetchedAt??e.generatedAt??e.fetchedAt;
 const ms=typeof stamp==='number'?stamp:Date.parse(stamp);
 const dated=Number.isFinite(ms)&&ms>0&&ms<=Date.now()+300000;
 const warningList=[...(Array.isArray(e.validation?.warnings)?e.validation.warnings:[]),...(Array.isArray(e.slo?.warnings)?e.slo.warnings:[])];
 const warnings=new Set(warningList.filter(w=>w&&w?.severity!=='info').map(w=>typeof w==='string'?w:JSON.stringify(w)));
 return [check('acquisition','Acquisition',error||e.error||e.ok===false?(e.data&&f!=='empty'?'degraded':'fault'):loading?'updating':e.ok===true&&e.validation?.passed===true?'healthy':'unknown',source),
 check('freshness','Producer freshness',['stale','expired'].includes(f)?'degraded':f==='fresh'&&dated?'healthy':f==='empty'?'neutral':'unknown',f),
 check('delivery','Delivery',fallback?'degraded':source==='unknown'||(source==='snapshot'&&e.data?.authority?.fallback!==false&&e.fallbackUsed===true)?'unknown':'neutral',fallback?'Fallback or retained data':source),
 check('validation','Data validation',e.validation?.passed===true?'healthy':e.validation?.passed===false?'degraded':'unknown'),
 check('slo','Dataset SLO',e.slo?.passed===false?'degraded':e.slo?.passed===true&&Number.isFinite(e.slo.score)?'healthy':'unknown',Number.isFinite(e.slo?.score)?e.slo.score+'/100':'Not evaluated'),
 check('warnings','Warnings',warnings.size?'degraded':'neutral',warnings.size+' distinct warnings')];
}
let snapshot=Object.freeze({});const listeners=new Set();const actions=new Map();
const emit=()=>{for(const f of listeners){try{f();}catch{}}};
export const subscribe=f=>{listeners.add(f);return()=>listeners.delete(f);};
export const getSnapshot=()=>snapshot;
export function publish(page,channel,checks){if(!Object.hasOwn(PAGE_ROUTES,page))return;const old=snapshot[page]?.[channel];const bounded=checks.slice(0,80).map(c=>check(c.id,c.label,c.status,c.detail));const fingerprint=JSON.stringify(bounded);if(old?.active&&old.fingerprint===fingerprint)return;snapshot=Object.freeze({...snapshot,[page]:{...snapshot[page],[channel]:{checks:bounded,fingerprint,active:true,evaluatedAt:Date.now(),previousStatus:old?severity(old.checks):null}}});emit();}
export function retire(page,channel){const old=snapshot[page]?.[channel];if(!old?.active)return;snapshot=Object.freeze({...snapshot,[page]:{...snapshot[page],[channel]:{...old,active:false}}});emit();}
export function registerAction(page,id,label,run){const k=page+'|'+id;const a={page,id,label,run};actions.set(k,a);return()=>{if(actions.get(k)===a)actions.delete(k);};}
export const getActions=page=>[...actions.values()].filter(a=>a.page===page);
export function summary(records={},current=true){const rows=Object.entries(records).filter(([,v])=>!current||v.active);const checks=rows.flatMap(([channel,v])=>v.checks.map(c=>({...c,channel})));return {status:severity(checks),checks,evaluatedAt:Math.max(0,...rows.map(([,v])=>v.evaluatedAt)),historical:!current&&rows.some(([,v])=>!v.active)};}
