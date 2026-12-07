import {reduceLifecycle,projectLifecycle,resolvePageHealth} from './lifecycle.js';
import {MODULE_IDS,PAGE_DEPENDENCIES} from './policies.js';
import {evaluateMarketClock} from './marketClock.js';
const rank={critical:7,major:6,degraded:5,unknown:4,updating:3,healthy:2,inactive:1};
const MAX_OPERATIONS=256;
const acceptedModules=new Set(MODULE_IDS);
const diagnosticOperations=new Set(['route-render','banner-render','page-audit','page-projection','provider-transport','civic-source-check','weather-model','civic-producer-processing','forecast-consensus','model-coverage','rss-feed','rss-proxy','rss-live-coverage','section-ranking','market-source-receipt','publisher-output','publisher-delivery','snapshot-slot','fx-reference','fx-cache-output','market-receipt-storage','topic-lookup','fund-nav','fund-history','instrument-quote','public-feed','refresh-lane','blacklist-write','removal-ledger-write','notice-ledger-write','retailer-channel']);
export function operationPolicy(receipt){
  const diagnosticOnly=diagnosticOperations.has(receipt.operation);
  const policy=receipt.moduleId==='offers'&&receipt.operation==='retailer-channel'?{importance:'optional',staleAfterMs:24*3600000,expiredAfterMs:48*3600000}:receipt.moduleId==='offers'&&receipt.operation==='retailer-coverage'?{importance:'optional',staleAfterMs:24*3600000,expiredAfterMs:48*3600000}:receipt.moduleId==='breaking'&&receipt.operation==='snapshot-delivery'?{importance:'essential',staleAfterMs:null,expiredAfterMs:null,expectedIntervalMs:null}:receipt.operation==='publisher-delivery'?{importance:'essential',staleAfterMs:null,expiredAfterMs:48*3600000}:receipt.operation==='instrument-quote'?{importance:'optional',staleAfterMs:48*3600000,expiredAfterMs:null}:receipt.operation==='fund-nav'?{importance:'optional',staleAfterMs:null,expiredAfterMs:7*86400000}:diagnosticOnly?{importance:receipt.operation==='route-render'?'essential':'optional',staleAfterMs:null,expiredAfterMs:null,graceMs:receipt.operation==='civic-source-check'?30*60000:0}:receipt.stage==='ranking'?{staleAfterMs:null,expiredAfterMs:null}:{};
  return {diagnosticOnly,policy};
}
const advisoryImpact=new Set(['page-audit','page-projection','model-coverage','civic-source-check','publisher-output','publisher-delivery','fx-reference','fx-cache-output','market-receipt-storage','topic-lookup','fund-nav','fund-history','instrument-quote','public-feed','refresh-lane','blacklist-write','removal-ledger-write','notice-ledger-write']);
// Each producer scope and operation owns its own state. A cache read or
// successful secondary widget cannot close an acquisition failure.
export function operationKey(e){return [e.moduleId,e.operation,e.scopeId,e.providerId||'-'].join('|');}
export function applyReceipt(states,receipt){
  if(!acceptedModules.has(receipt.moduleId)||['join-acquisition','cache-read','audit-detail','audit-detail-limit'].includes(receipt.operation))return true;
  const key=operationKey(receipt);
  if(!states.has(key)&&states.size>=MAX_OPERATIONS){
    // Keep the projection bounded without permanently starving new modules.
    // Prefer an old settled advisory operation over an active incident.
    const candidate=[...states.values()].filter(row=>!row.state.activeSpans.some(id=>!row.state.activeSpanStarts?.[id]||receipt.observedAt-row.state.activeSpanStarts[id]<120000)&&row.state.incident?.state!=='active')
      .sort((a,b)=>Number(b.diagnosticOnly)-Number(a.diagnosticOnly)||(a.state.lastResultAt||0)-(b.state.lastResultAt||0))[0];
    if(!candidate)return false;
    states.delete(candidate.key);
  }
  const old=states.get(key);
  const {diagnosticOnly,policy}=operationPolicy(receipt);
  const state=reduceLifecycle(old?.state,receipt,policy);
  states.set(key,{key,moduleId:receipt.moduleId,operation:receipt.operation,scopeId:receipt.scopeId,providerId:receipt.providerId,diagnosticOnly,policy,state});
  return true;
}
export function projectOperation({state,policy,...row},now=Date.now()){
    const projected=projectLifecycle(state,row.moduleId,now,policy);
    const clock=state.marketClockPolicy?evaluateMarketClock(state.marketClockPolicy,state.producerClockLabel,now):null;
    return {...row,...projected,...(clock?{marketFreshness:clock.freshness,missedExpectedFixings:clock.missedExpectedFixings??null,producerClockLabel:state.producerClockLabel}:{}),...(clock&&rank[clock.severity]>rank[projected.severity]?{severity:clock.severity,condition:clock.condition}:{})};
}
export function getProjection(states,now=Date.now()){return assembleProjection([...states.values()].map(row=>projectOperation(row,now)),now);}
export function assembleProjection(operations,now=Date.now()){
  const modules=aggregateModules(operations);
  const scopes=Object.create(null);
  // Only producer scopes with actual output or advisory evidence. Global
  // aggregate failures cannot stand in for a selected city or instrument.
  const groups=new Map(),renders=new Map();
  for(const row of operations){
    if(row.operation==='route-render'&&!renders.has(row.scopeId))renders.set(row.scopeId,row);
    if(!['weather','civic','market','following','newspaper','offers'].includes(row.moduleId)||!row.scopeId||row.scopeId==='default'||row.scopeId==='unknown')continue;
    const id=row.moduleId+'|'+row.scopeId;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(row);
  }
  for(const [key,rows] of groups){
    const moduleId=rows[0].moduleId;
    // A validated FX pair output is authoritative for that pair, not for
    // the entire Market module. Cache read alone cannot erase acquisition failure.
    const value=aggregateScopedRows(rows,moduleId);
    if(value)scopes[key]=value;
  }
  const pages=Object.fromEntries(Object.keys(PAGE_DEPENDENCIES).map(page=>{
    const resolved=resolvePageHealth(page,modules),render=renders.get(page);
    if(!render)return [page,resolved];
    const issues=['critical','major','degraded'].includes(render.severity)?[...resolved.issues,render]:resolved.issues;
    return [page,{...resolved,dependencies:[...resolved.dependencies,render],issues,activity:resolved.activity||render.activity,...(rank[render.severity]>rank[resolved.severity]?{severity:render.severity,condition:render.condition}:{})}];
  }));
  const routeFaults=operations.filter(row=>row.operation==='route-render'&&['critical','major','degraded'].includes(row.severity));
  if(routeFaults.length){const top=routeFaults.reduce((a,b)=>rank[b.severity]>rank[a.severity]?b:a);const base=modules.application;if(!base||rank[top.severity]>rank[base.severity])modules.application={...top,activity:!!(base?.activity||top.activity)};}
  return {evaluatedAt:now,modules,pages,operations,scopes};
}

export function aggregateModules(operations){
  const modules={};
  for(const item of operations){
    // Individual provider outages remain visible in operations; aggregate usable
    // output/coverage receipts determine page impact, not a single HTTP failure.
    if(item.diagnosticOnly)continue;
    const old=modules[item.moduleId];
    if(!old||rank[item.severity]>rank[old.severity])modules[item.moduleId]={...item,activity:!!(old?.activity||item.activity)};
    else if(item.activity&&!old.activity)modules[item.moduleId]={...old,activity:true};
  }
  // Provider failures can degrade a usable aggregate, not make it critical.
  for(const item of operations){
    if(!advisoryImpact.has(item.operation))continue;
    const base=modules[item.moduleId];
    const fault=['critical','major','degraded'].includes(item.severity);
    if(fault&&(!base||rank[base.severity]<rank.degraded)){
      // Observed advisory failure must be visible even before the aggregate
      // result exists. Advisory success alone never proves module health.
      modules[item.moduleId]={...item,severity:'degraded',activity:!!(base?.activity||item.activity),aggregateObserved:!!base,advisoryImpact:true};
    }else if(base&&item.activity&&!base.activity)modules[item.moduleId]={...base,activity:true};
  }
  return modules;
}

// Consumer output takes precedence over transport availability. Older cache
// results must not outvote newer acquisitions. A retained/current cache can
// support the selected instrument while its failed acquisition stays visible.
export function aggregateScopedRows(rows,moduleId){
 if(moduleId==='offers'){const channel=rows.find(r=>r.operation==='retailer-channel');return channel||null;}
 if(moduleId==='newspaper'){
  const delivered=rows.find(row=>row.operation==='publisher-delivery');
  if(delivered)return {...delivered,activity:rows.some(row=>row.activity)};
  // A transport/edition attempt is not evidence that the page accepted it.
  return null;
 }
 if(moduleId==='following'&&rows.some(row=>row.operation==='topic-lookup')){
  const lookup=rows.find(row=>row.operation==='topic-lookup');
  return {...lookup,activity:rows.some(row=>row.activity)};
 }
 if(moduleId==='weather'){
  const delivered=rows.find(row=>row.operation==='city-delivery');
  if(delivered?.lastResultAt!=null){
   const acquisition=rows.find(row=>row.operation==='city-output');
   const rest=rows.filter(row=>row.operation!=='city-output'&&row.operation!=='city-delivery');
   let output=aggregateModules([delivered,...rest])[moduleId];
   if(acquisition&&['critical','major','degraded'].includes(acquisition.severity)&&rank[output.severity]<rank.degraded){
    output={...output,severity:'degraded',condition:acquisition.condition,relatedOperationKey:acquisition.key};
   }
   return {...output,activity:rows.some(row=>row.activity)};
  }
 }
 if(moduleId==='market'){
  const instruments=rows.filter(row=>['fund-nav','fund-history','instrument-quote'].includes(row.operation));
  if(instruments.length){const worst=instruments.reduce((a,b)=>rank[b.severity]>rank[a.severity]?b:a);return {...worst,activity:rows.some(row=>row.activity),scopeIssues:instruments.filter(row=>['critical','major','degraded'].includes(row.severity))};}
 }
 if(moduleId==='market'&&rows[0].scopeId.startsWith('FX:')){
  const acquisition=rows.find(row=>row.operation==='fx-reference'),cache=rows.find(row=>row.operation==='fx-cache-output');
  const terminal=[acquisition,cache].filter(row=>row?.lastResultAt!=null).sort((a,b)=>b.lastResultAt-a.lastResultAt);
  const latest=terminal[0];
  if(latest){
   let output={...latest,activity:rows.some(row=>row.activity)};
   if(latest===cache&&acquisition&&['critical','major','degraded'].includes(acquisition.severity)&&rank[output.severity]<rank.degraded)output={...output,severity:'degraded',condition:acquisition.condition,relatedOperationKey:acquisition.key};
   return output;
  }
  const active=rows.find(row=>row.activity);
  if(active)return {...active,severity:'updating',condition:'FRESH-12'};
 }
 return aggregateModules(rows)[moduleId];
}
