import {MODULE_IDS,PAGE_DEPENDENCIES} from './policies.js';
import {resolvePageHealth} from './lifecycle.js';
import {operationPolicy,projectOperation} from './projection.js';
import {reduceLifecycle} from './lifecycle.js';
import {normalizeReceipt} from './contracts.js';
const modules=new Set(MODULE_IDS),failure=new Set(['failed','partial']);
const terminal=new Set(['failed','partial','success','empty','unknown']);
const ignored=new Set(['audit-detail','audit-detail-limit','cache-read','join-acquisition','journal-delivery']);
const rank={critical:3,major:2,degraded:1};
const MAX_FAULTS=32;
const advisory=new Set(['page-audit','page-projection','provider-transport','civic-source-check','weather-model','model-coverage','rss-feed','rss-proxy','rss-live-coverage','section-ranking','market-source-receipt','publisher-output','publisher-delivery','fx-reference','fx-cache-output','market-receipt-storage','topic-lookup','fund-nav','fund-history','instrument-quote','public-feed','refresh-lane','blacklist-write','removal-ledger-write','notice-ledger-write','retailer-channel']);
export function createEmergencyHealth({clock=Date.now,limit=MAX_FAULTS}={}){
 const faults=new Map(),seeds=new Map();let overflow=0,revision=0,cache=null;
 function observe(e){
   if(!modules.has(e.moduleId)||e.moduleId==='diagnostics'||(ignored.has(e.operation)||e.operation==='banner-render')||!terminal.has(e.outcome))return false;
   const bad=e.usable===false||failure.has(e.outcome)||e.coverage==='partial'||e.delivery==='retained'||e.delivery==='fallback';
   if(!bad&&!faults.size)return false;
   const key=[e.moduleId,e.operation,e.scopeId||'default',e.providerId||'-'].join('|'),previous=faults.get(key);
   if(previous&&(e.observedAt<previous.lastResultAt||(e.observedAt===previous.lastResultAt&&e.sessionId===previous.lastSessionId&&e.sequence<=previous.lastSequence)||e.startedAt&&previous.lastResultStartedAt&&e.startedAt<previous.lastResultStartedAt))return false;
   if(!bad){
     // An unknown result cannot clear known failure; only usable delivery.
     if(previous&&e.usable===true&&['success','empty'].includes(e.outcome)&&e.delivery!=='cache'){
        const candidate=normalizeReceipt(e,e),{policy,diagnosticOnly}=operationPolicy(candidate);
        const row={key,moduleId:candidate.moduleId,operation:candidate.operation,scopeId:candidate.scopeId,providerId:candidate.providerId,diagnosticOnly,policy,state:reduceLifecycle(null,candidate,policy)};
        if(projectOperation(row,clock()).severity==='healthy'){faults.delete(key);seeds.delete(key);revision++;return true;}
      }
     return false;
   }
   // Emergency view is deliberately conservative: per-provider failure is
   // an advisory warning, not proof of application-wide outage.
   const severity=e.operation==='route-render'?'critical':advisory.has(e.operation)?'degraded':e.usable===false?'major':'degraded';
   if(!previous&&faults.size>=limit){overflow++;revision++;return overflow===1;}
   const condition=(e.reasonCodes||[]).find(x=>/^(FEED|FRESH|REC|DATA|PROC|APP|STORE|PERF|OBS)-\d+$/.test(x))||(e.usable===false?'FEED-12':'DATA-06');
   // Keep at most the first and latest actual sanitized fault receipts for
   // worker restart. Replaying these is live-state recovery, not new history.
   const seed=normalizeReceipt(e,e);delete seed.detail;
   const priorSeed=seeds.get(key);seeds.set(key,{first:priorSeed?.first||seed,latest:seed});
   faults.set(key,{key,moduleId:e.moduleId,operation:e.operation,scopeId:e.scopeId||'default',providerId:e.providerId||null,severity,condition,activity:false,lastResultAt:e.observedAt,lastSessionId:e.sessionId??null,lastSequence:e.sequence??null,lastResultStartedAt:e.startedAt??null,lastAttemptAt:e.observedAt,usable:e.usable??null,traceId:e.traceId||null,runId:e.runId||null,emergency:true});revision++;return !previous||previous.severity!==severity||previous.condition!==condition||previous.usable!==(e.usable??null);
 }
 function snapshot(){
   if(cache?.revision===revision)return cache.value;
   const operations=[...faults.values()],aggregate={},scopes={};
   for(const row of operations){
     if(row.operation==='route-render')continue;
     const old=aggregate[row.moduleId];if(!old||rank[row.severity]>rank[old.severity])aggregate[row.moduleId]=row;
     const scopeKey=row.moduleId+'|'+row.scopeId,oldScope=scopes[scopeKey];if(!oldScope||rank[row.severity]>rank[oldScope.severity])scopes[scopeKey]=row;
   }
   const pages=Object.fromEntries(Object.keys(PAGE_DEPENDENCIES).map(page=>{
     const result=resolvePageHealth(page,aggregate),render=operations.find(row=>row.operation==='route-render'&&row.scopeId===page);
     return [page,render?{...result,severity:'critical',condition:render.condition,dependencies:[...result.dependencies,render],issues:[...result.issues,render]}:result];
   }));
   const value={evaluatedAt:clock(),emergency:true,projectionOverflow:overflow,operations,modules:aggregate,pages,scopes,historicalIncidents:[],continuity:{state:'worker-unavailable-partial'}};
   cache={revision,value};return value;
 }
 function recoverySeeds(){return [...seeds.values()].flatMap(row=>row.first.eventId===row.latest.eventId?[row.first]:[row.first,row.latest]).sort((a,b)=>a.observedAt-b.observedAt||a.sequence-b.sequence);}
 function clear(){faults.clear();seeds.clear();overflow=0;revision++;cache=null;}
 return {observe,snapshot,clear,recoverySeeds};
}
