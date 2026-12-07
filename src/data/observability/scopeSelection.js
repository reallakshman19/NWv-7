import {resolvePageHealth} from './lifecycle.js';
import {aggregateModules,aggregateScopedRows} from './projection.js';
import {currentScopeRow} from './scopeRoster.js';
const unknown=(moduleId,scopeId)=>({moduleId,scopeId,severity:'unknown',condition:'FEED-14',activity:false});
const rank={critical:7,major:6,degraded:5,unknown:4,updating:3,healthy:2,inactive:1};
const allowedModules=new Set(['weather','civic','market','following','newspaper']);
const allowedPages=new Set(['main','weather','up-ahead','markets','following','newspaper']);
const safe=/^[A-Za-z0-9_.:-]{1,96}$/;
// Selection is transient UI state, never a journal receipt or a new request.
// A selected scope with no observation stays unknown. Never substitute another
// city's or instrument's successful output.
export function normalizeSelection(raw={}){
 const filters={};
 for(const [moduleId,values] of Object.entries(raw.filters||{})){
  if(!allowedModules.has(moduleId)||!Array.isArray(values))continue;
  filters[moduleId]=[...new Set(values.filter(v=>typeof v==='string'&&safe.test(v)))].slice(0,32).sort();
 }
 const homeDeps=raw.dependencies==='home-timeline'||Array.isArray(raw.dependencies)&&raw.dependencies[0]==='homeTimeline'?['homeTimeline','weather','breaking']:raw.dependencies==='home-newspaper'||Array.isArray(raw.dependencies)&&raw.dependencies[0]==='homeNewspaper'?['homeNewspaper','weather','breaking']:null;
 return {filters,dependencies:homeDeps||((raw.dependencies==='civic-only'||Array.isArray(raw.dependencies)&&raw.dependencies.length===1&&raw.dependencies[0]==='civic')?['civic']:null)};
}
function calculatePageHealth(projection,page,selection,roster){
 if(!selection&&!Object.keys(roster).length)return projection?.pages?.[page]||null;
 const modules=currentModules(projection,roster,selection?.filters?.following);
 for(const [moduleId,ids] of Object.entries(selection?.filters||{})){
  const rows=ids.map(id=>currentScopedOutput(projection,moduleId,id,roster)||unknown(moduleId,id));
  if(!rows.length){if(moduleId==='following'&&roster[moduleId]?.ids.length)continue;modules[moduleId]=roster[moduleId]?.ids.length===0?inactive(moduleId):unknown(moduleId,null);continue;}
  const top=rows.reduce((a,b)=>rank[b.severity]>rank[a.severity]?b:a);
  // Following remote lookup is optional: unsearched topics must not make
  // an otherwise working local/public matching desk unknown.
  if(moduleId==='following'){
   const base=modules.following;
   const faults=rows.filter(x=>['critical','major','degraded'].includes(x.severity));
   if(base&&rank[base.severity]>=rank.degraded)continue;
   if(faults.length)modules.following={...faults[0],severity:'degraded',activity:rows.some(x=>x.activity)||!!base?.activity,selectedScopes:ids,scopeIssues:faults};
   else if(base)modules.following={...base,activity:!!base.activity||rows.some(x=>x.activity)};
   else modules.following=unknown('following',null);
  }else modules[moduleId]={...top,activity:rows.some(x=>x.activity),selectedScopes:ids,scopeIssues:rows.filter(x=>['critical','major','degraded'].includes(x.severity))};
 }
 const base=resolvePageHealth(page,modules,selection?.dependencies);
 const issues=base.issues.flatMap(row=>row.scopeIssues?.length?row.scopeIssues.map(issue=>({...issue,severity:row.severity==='degraded'?'degraded':issue.severity})): [row]);
 const resolved={...base,issues};
 const render=projection?.operations?.find(row=>row.operation==='route-render'&&row.scopeId===page);
 if(!render)return resolved;
 return {...resolved,dependencies:[...resolved.dependencies,render],issues:['critical','major','degraded'].includes(render.severity)?[...resolved.issues,render]:resolved.issues,activity:resolved.activity||render.activity,...(rank[render.severity]>rank[resolved.severity]?{severity:render.severity,condition:render.condition}:{})};
}
export function matchesSelectedScope(row,selection){
 if(!selection||!Object.hasOwn(selection.filters,row.moduleId))return true;
 if(row.moduleId==='following'&&row.operation!=='topic-lookup')return true;
 return selection.filters[row.moduleId].includes(row.scopeId);
}
export function createScopeSelectionStore(){
 const entries=new Map(),listeners=new Set();
 const emit=()=>{for(const listener of listeners){try{listener();}catch{/* advisory */}}};
 function register(page,raw){
  if(!allowedPages.has(page))return()=>{};
  const value=normalizeSelection(raw),token={};
  entries.set(page,{token,value});emit();
  return()=>{if(entries.get(page)?.token===token){entries.delete(page);emit();}};
 }
 return {register,get:page=>entries.get(page)?.value||null,subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);}};
}
export const scopeSelectionStore=createScopeSelectionStore();

const inactive=moduleId=>({moduleId,severity:'inactive',condition:'FEED-15',activity:false});
function currentScopedOutput(projection,moduleId,id,roster){
 const active=roster[moduleId];
 if(!active)return projection?.scopes?.[moduleId+'|'+id];
 if(!active.ids.includes(id))return inactive(moduleId);
 if(!active.cutoffs[id])return projection?.scopes?.[moduleId+'|'+id];
 const rows=(projection?.operations||[]).filter(row=>row.moduleId===moduleId&&row.scopeId===id&&currentScopeRow(row,roster));
 return rows.length?aggregateScopedRows(rows,moduleId):null;
}
export function currentModules(projection,roster={},selectedTopics=null){
 const modules={...projection?.modules};
 for(const moduleId of Object.keys(roster)){
  const active=roster[moduleId];
  if(!active.ids.length){modules[moduleId]=inactive(moduleId);continue;}
  if(moduleId==='following'){
   const rows=(projection?.operations||[]).filter(row=>row.moduleId===moduleId&&currentScopeRow(row,roster)&&(row.operation!=='topic-lookup'||selectedTopics===null||selectedTopics.includes(row.scopeId)));
   modules[moduleId]=aggregateModules(rows)[moduleId]||unknown(moduleId,null);continue;
  }
  const rows=active.ids.map(id=>currentScopedOutput(projection,moduleId,id,roster)||unknown(moduleId,id));
  const top=rows.reduce((a,b)=>rank[b.severity]>rank[a.severity]?b:a);
  modules[moduleId]={...top,activity:rows.some(row=>row.activity),scopeIssues:rows.filter(row=>['critical','major','degraded'].includes(row.severity))};
 }
 return modules;
}

// The navigation also receives high-frequency dispatch status updates. Reuse
// derived state while the immutable projection, roster and selection agree.
const emptyRoster=Object.freeze({});
let cachedProjection,cachedRoster;const pageCache=new Map();
export function scopedPageHealth(projection,page,selection,roster=emptyRoster){
 if(cachedProjection!==projection||cachedRoster!==roster){cachedProjection=projection;cachedRoster=roster;pageCache.clear();}
 const cached=pageCache.get(page);
 if(cached&&cached.selection===selection)return cached.value;
 const value=calculatePageHealth(projection,page,selection,roster);
 if(pageCache.size>=32)pageCache.clear();
 pageCache.set(page,{selection,value});return value;
}
