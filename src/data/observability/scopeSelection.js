import {resolvePageHealth} from './lifecycle.js';
const unknown=(moduleId,scopeId)=>({moduleId,scopeId,severity:'unknown',condition:'FEED-14',activity:false});
const rank={critical:7,major:6,degraded:5,unknown:4,updating:3,healthy:2,inactive:1};
const allowedModules=new Set(['weather','civic','market']);
const allowedPages=new Set(['weather','up-ahead','markets']);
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
 return {filters,dependencies:(raw.dependencies==='civic-only'||Array.isArray(raw.dependencies)&&raw.dependencies.length===1&&raw.dependencies[0]==='civic')?['civic']:null};
}
export function scopedPageHealth(projection,page,selection){
 if(!selection)return projection?.pages?.[page]||null;
 const modules={...projection?.modules};
 for(const [moduleId,ids] of Object.entries(selection.filters)){
  const rows=ids.map(id=>projection?.scopes?.[moduleId+'|'+id]||unknown(moduleId,id));
  if(!rows.length){modules[moduleId]=unknown(moduleId,null);continue;}
  const top=rows.reduce((a,b)=>rank[b.severity]>rank[a.severity]?b:a);
  modules[moduleId]={...top,activity:rows.some(x=>x.activity),selectedScopes:ids,scopeIssues:rows.filter(x=>['critical','major','degraded'].includes(x.severity))};
 }
 const base=resolvePageHealth(page,modules,selection.dependencies);
 const issues=base.issues.flatMap(row=>row.scopeIssues?.length?row.scopeIssues.map(issue=>({...issue,severity:row.severity==='degraded'?'degraded':issue.severity})): [row]);
 const resolved={...base,issues};
 const render=projection?.operations?.find(row=>row.operation==='route-render'&&row.scopeId===page);
 if(!render)return resolved;
 return {...resolved,dependencies:[...resolved.dependencies,render],issues:['critical','major','degraded'].includes(render.severity)?[...resolved.issues,render]:resolved.issues,activity:resolved.activity||render.activity,...(rank[render.severity]>rank[resolved.severity]?{severity:render.severity,condition:render.condition}:{})};
}
export function matchesSelectedScope(row,selection){
 if(!selection||!Object.hasOwn(selection.filters,row.moduleId))return true;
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
