import {MODULE_IDS,PAGE_DEPENDENCIES} from './policies.js';
import {currentModules,matchesSelectedScope,scopedPageHealth} from './scopeSelection.js';
import {currentScopeRow} from './scopeRoster.js';
import {conditionLabel} from './healthView.js';
import {getScopeLabel} from './scopeLabels.js';
const rank={critical:7,major:6,degraded:5,unknown:4,updating:3,healthy:2,inactive:1};
export const faultSeverity=s=>['critical','major','degraded'].includes(s);
const names={main:'Top stories',sections:'Sections feeds',breaking:'Breaking news',insight:'Insight',upAhead:'Up Ahead',civic:'Civic notices',alerts:'Alerts',offers:'Offers',weather:'Weather',market:'Market',newspaper:'Newspaper',buzz:'Tech & social',following:'Following',planner:'My planner',settings:'Settings',refresh:'Refresh',qualityDashboard:'Quality dashboard',sourceHealth:'Source health',application:'Application',diagnostics:'Diagnostic worker'};
const operations={'dataset-load':'Dataset delivery','route-render':'Page rendering','fund-nav':'Mutual fund NAV','fund-history':'Fund history','instrument-quote':'Equity quote','publisher-delivery':'Publisher edition','city-output':'City forecast acquisition','city-delivery':'City forecast display','civic-source-check':'Civic source check','civic-producer-processing':'Civic recognition','section-ranking':'Section ranking','audit-detail':'Decision evidence','audit-detail-limit':'Capture coverage','journal-delivery':'Diagnostic delivery loss','snapshot-delivery':'Snapshot delivery','topic-lookup':'Topic lookup','fx-reference':'FX reference rate'};
export const humanize=s=>String(s||'Not observed').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]+/g,' ').replace(/^./,c=>c.toUpperCase());
export const moduleLabel=id=>names[id]||humanize(id);
export const operationLabel=id=>operations[id]||humanize(id);
export function scopeLabel(row){const id=row.scopeId;return getScopeLabel(row.moduleId,id)||(id?.startsWith('custom-')?(id.includes('fund')?'Private fund':id.includes('equity')?'Private equity':'Private selection'):!id||id==='default'?'General':humanize(id));}
export function sortedRows(rows){return [...rows].sort((a,b)=>(rank[b.severity]||0)-(rank[a.severity]||0)||(b.lastResultAt||b.lastAttemptAt||0)-(a.lastResultAt||a.lastAttemptAt||0)||String(a.key).localeCompare(String(b.key)));}
export function makeConsoleModel(projection,page,selection,roster={},scope='page'){
 const current=(projection?.operations||[]).filter(row=>currentScopeRow(row,roster));
 const pageHealth=scopedPageHealth(projection,page,selection,roster);
 const deps=pageHealth?.dependencies?.map(x=>x.moduleId)||PAGE_DEPENDENCIES[page]||[];
 const retired=[...(projection?.scopeRetirement?.recent||[]),...(projection?.operations||[]).filter(row=>!currentScopeRow(row,roster))];
 const rows=sortedRows(scope==='retired'?[...new Map(retired.map(x=>[x.key,{...x,historical:true}])).values()]:scope==='page'?current.filter(row=>row.operation==='route-render'?row.scopeId===page:deps.includes(row.moduleId)&&matchesSelectedScope(row,selection)):current);
 const currentFaults=scope==='retired'?[]:scope==='page'?pageHealth?.issues||[]:Object.values(currentModules(projection,roster)).filter(row=>row.moduleId!=='diagnostics'&&faultSeverity(row.severity)).flatMap(row=>row.scopeIssues?.length?row.scopeIssues:[row]);
 const issues=sortedRows(currentFaults);const ids=new Set(),distinct=issues.filter(row=>{const id=row.incident?.id||row.key||row.moduleId+'|'+row.scopeId;if(ids.has(id))return false;ids.add(id);return true;});
 const observedModules=scope==='page'&&pageHealth?.dependencies?pageHealth.dependencies:Object.entries(currentModules(projection,roster)).map(([id,row])=>({...row,moduleId:id}));
 const modulesById=new Map(observedModules.map(x=>[x.moduleId,x]));
 const modules=MODULE_IDS.filter(id=>(id!=='diagnostics'||scope==='page')&&(scope!=='page'||deps.includes(id))).map(id=>modulesById.get(id)||{moduleId:id,severity:'unknown',condition:'FEED-14'});
 const counts={critical:0,major:0,degraded:0,unknown:0,healthy:0};
 for(const row of distinct)if(faultSeverity(row.severity))counts[row.severity]++;
 for(const row of modules){if(row.severity==='unknown')counts.unknown++;if(row.severity==='healthy')counts.healthy++;}
 return {rows,issues:distinct,counts,modules:[...modules,...(scope==='all'?[modulesById.get('diagnostics')||{moduleId:'diagnostics',severity:'unknown',condition:'FEED-14'}]:[])],observed:!!projection};
}
export function filterOperations(rows,{moduleId='',severity='',query=''}={}){
 const q=query.trim().toLowerCase();return rows.filter(row=>(!moduleId||row.moduleId===moduleId)&&(!severity||(severity==='faults'?faultSeverity(row.severity):row.severity===severity))&&(!q||[moduleLabel(row.moduleId),operationLabel(row.operation),scopeLabel(row),row.providerId,conditionLabel(row.condition)].join(' ').toLowerCase().includes(q)));
}
export function traceEvents(result){
 const events=new Map(),transitions=new Map();
 for(const row of result?.rows||[]){
   for(const e of row.segment?.events||row.events||[])events.set(e.eventId,e);
   for(const t of row.incidentTransitions||row.transitions||[])transitions.set(t.eventId,t);
 }
 return [...events.values()].sort((a,b)=>a.observedAt-b.observedAt||a.sequence-b.sequence).map(e=>({...e,incidentTransition:transitions.get(e.eventId)||null}));
}
// Run-local ordinals are not cross-run story identity. Compare only observed
// metric distributions and counts, never infer added/removed story identities.
export function summarizeRun(events){
 const stages={},decisions={},ranks={},metrics={};
 for(const e of events){
   if(e.operation==='audit-detail'){
     for(const row of e.detail?.rows||[]){const key=e.detail.kind+' / '+row.disposition;decisions[key]=(decisions[key]||0)+1;const rank=row.values?.displayedRank??row.values?.selectedRank;if(Number.isFinite(rank))ranks[e.detail.kind]=(ranks[e.detail.kind]||0)+1;}continue;
   }
   if(e.operation==='audit-detail-limit')continue;
   if(e.outcome==='started')continue;
   const key=e.stage+' / '+e.outcome;stages[key]=(stages[key]||0)+1;
   for(const [name,value] of Object.entries(e.metrics||{}))if(Number.isFinite(value)){const metric=e.operation+' / '+name;metrics[metric]=(metrics[metric]||0)+value;}
 }
 return {stages,decisions,ranks,metrics};
}
export function compareRuns(a,b){const x=summarizeRun(a),y=summarizeRun(b);return Object.keys(x).flatMap(group=>[...new Set([...Object.keys(x[group]),...Object.keys(y[group])])].sort().map(key=>({group,key,a:x[group][key]??null,b:y[group][key]??null,delta:Object.hasOwn(x[group],key)&&Object.hasOwn(y[group],key)?y[group][key]-x[group][key]:null})));}

// Closed and retired episodes remain discoverable without rendering the entire
// bounded incident history at once. Current row wins over its historical copy.
export function incidentList(model,projection,{scope='all',selection=null,filter='active'}={}){
 if(!model)return [];
 const archived=(projection?.historicalIncidents||[]).filter(x=>scope==='all'||scope==='retired'&&x.disposition==='retired'||scope==='page'&&model.modules.some(m=>m.moduleId===x.moduleId)&&matchesSelectedScope(x,selection));
 const live=model.rows.filter(x=>x.incident||faultSeverity(x.severity));
 return sortedRows([...new Map([...archived,...live].map(x=>[x.incident?.id||x.key,x])).values()].filter(x=>filter==='all'||filter==='recovered'&&x.incident?.state==='recovered'||filter==='active'&&!x.historical&&x.incident?.state!=='recovered'));
}
