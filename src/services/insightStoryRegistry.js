import policy from '../../config/insight_editorial_policy.json';
import {catalogParents} from './insightEventCatalog.js';
const STORAGE_KEY='insight_pipeline_cache_story_registry';
const unique=values=>[...new Set(values.filter(Boolean))];
const get=(result,id)=>result?.storiesById instanceof Map?result.storiesById.get(id):result?.storiesById?.[id];
const linkKeys=(result,parent)=>{
 const ids=unique([...(parent.clusterStoryIds||[]),...(parent.childStoryIds||[])]);
 return unique(ids.flatMap(id=>{const row=get(result,id);return row?['id:'+id,...(row.canonicalUrl?['url:'+row.canonicalUrl]:[])]:[];}));
};
function edition(result,observedAt){
 return catalogParents(result).map(parent=>{
  const keys=linkKeys(result,parent);
  const refs=unique((parent.clusterStoryIds||[]).flatMap(id=>{
   const ref=get(result,id)?.threadReference;
   return ref?.relation==='thread'&&ref.anchorReportId?['id:'+ref.anchorReportId]:[];
  }));
  return {parentId:parent.parentId,keys,refs,headline:parent.canonicalHeadline||'',observedAt};
 });
}
const addIndex=(map,key,id)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(id);};
const recordKey=row=>encodeURIComponent(row.parentId)+'|'+encodeURIComponent(row.keys.find(key=>key.startsWith('id:'))||'');
/** Compact continuity metadata piggybacks on the existing edition cache.
 * Only unique one-to-one source identity carries an ID forward. Thread edges
 * connect distinct occurrences, never merge them or become factual chronology. */
export function reconcileStoryRegistry(result,previous,observedAt){
 const stamp=Number(observedAt)||0,cutoff=stamp-policy.storyHistoryRetentionDays*86400000;
 const now=edition(result,stamp);
 const previousRecords=previous?.storyRegistry?.records||
  edition(previous,Number(previous?.sourceSnapshotTs)||0).map(row=>({...row,id:'story:'+recordKey(row),history:[],linked:[]}));
 const old=previousRecords.filter(row=>!stamp||!row.observedAt||row.observedAt>=cutoff);
 const index=new Map(),byId=new Map(old.map(row=>[row.id,row]));
 for(const row of old)if(!row.retiredAmbiguous)for(const key of row.keys)addIndex(index,key,row.id);
 const matched=now.map(row=>unique(row.keys.flatMap(key=>[...(index.get(key)||[])])));
 const claims=new Map();matched.forEach((ids,i)=>ids.forEach(id=>addIndex(claims,id,i)));
 const used=new Set(),records=now.map((row,i)=>{
  const candidates=matched[i],prior=candidates.length===1&&claims.get(candidates[0])?.size===1?byId.get(candidates[0]):null;
  const id=prior?.id||'story:'+recordKey(row)+'@'+stamp;
  if(prior)used.add(prior.id);
  const history=prior?[...(prior.history||[])]:[];
  if(prior&&prior.headline&&prior.headline!==row.headline)history.push({headline:prior.headline,observedAt:prior.observedAt});
  return {...row,id,history:history.slice(-policy.storyHistoryMaxEntries),linked:[],predecessors:prior?(prior.predecessors||[]):candidates,continuity:prior?'retained':candidates.length?'ambiguous':'new'};
 });
 const activeIndex=new Map();
 for(const row of records)for(const key of row.keys)addIndex(activeIndex,key,row.id);
 for(const row of records){
  const linked=new Set();
  for(const key of row.refs){
   const active=activeIndex.get(key),historic=index.get(key);
   const candidates=active?.size?active:historic;
   if(candidates?.size===1)for(const id of candidates)if(id!==row.id)linked.add(id);
  }
  const prior=byId.get(row.id);
  for(const id of prior?.linked||[])if(id!==row.id)linked.add(id);
  row.linked=[...linked];
 }
 // Keep inactive historical entries only inside the configured horizon. Do not
 // duplicate a current record or let a retired split reattach by ambiguous key.
 const retired=old.filter(row=>!used.has(row.id)).map(row=>claims.has(row.id)?{...row,retiredAmbiguous:true}:row).sort((a,b)=>b.observedAt-a.observedAt).slice(0,policy.storyHistoryMaxRetiredRecords);
 const all=[...records,...retired];
 const known=new Set(all.map(row=>row.id));
 for(const row of records)row.linked=row.linked.filter(id=>known.has(id));
 return {version:1,observedAt:stamp,records:all,active:records.map(row=>[row.parentId,row.id])};
}
export function attachStoryRegistry(result,previous,observedAt){
 if(!result||!Array.isArray(result.parents)||!result.parents.length)return result;
 return {...result,storyRegistry:reconcileStoryRegistry(result,previous,observedAt)};
}
export function storyRegistryIndex(result){
 const registry=result?.storyRegistry;
 const records=new Map((registry?.records||[]).map(row=>[row.id,row]));
 return new Map((registry?.active||[]).flatMap(([parent,id])=>{
  const row=records.get(id);if(!row)return [];
  return [[parent,{id:row.id,history:row.history||[],continuity:row.continuity,
    linked:(row.linked||[]).map(key=>records.get(key)).filter(Boolean).map(({id,headline,observedAt})=>({id,headline,observedAt})),predecessors:(row.predecessors||[]).map(key=>records.get(key)).filter(Boolean).map(({id,headline,observedAt})=>({id,headline,observedAt}))}]];
 }));
}


// Bounded continuity metadata in the existing presentation storage.
function usableRegistry(value){
 return value?.version===1&&Number.isFinite(value.observedAt)&&Array.isArray(value.records)&&
   Array.isArray(value.active)&&value.records.every(row=>row&&typeof row.id==='string'&&Array.isArray(row.keys)&&Array.isArray(row.history)&&Array.isArray(row.linked));
}
export function readStoredStoryRegistry(){
 try{const value=JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY)||'null');return usableRegistry(value)?value:null;}catch{return null;}
}
export function storeStoryRegistry(value){
 if(!usableRegistry(value))return false;
 try{
  const storage=globalThis.localStorage;if(!storage)return false;
  const prior=readStoredStoryRegistry();
  if(prior&&prior.observedAt>value.observedAt)return false;
  storage.setItem(STORAGE_KEY,JSON.stringify(value));return true;
 }catch{return false;}
}
export function chooseStoryHistory(previous,published,observedAt){
 const candidates=[previous?.storyRegistry,published,readStoredStoryRegistry()].filter(value=>usableRegistry(value)&&value.observedAt<=observedAt);
 candidates.sort((a,b)=>b.observedAt-a.observedAt);
 return candidates.length?{...previous,storyRegistry:candidates[0]}:previous;
}
