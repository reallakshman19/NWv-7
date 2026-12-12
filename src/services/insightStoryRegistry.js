import {newsUrl} from './newsStoryIdentity.js';
import {reconcileHistoricalSources} from './insightHistoricalSourceIndex.js';
import {encodeInsightRegistry,decodeInsightRegistry} from './insightRegistryWire.js';
import {INSIGHT_RETENTION_HOURS} from './insightRetention.js';
import historyPolicy from '../../config/insight_history.json';
import {INSIGHT_HISTORY_HOURS} from './insightHistoryPolicy.js';
import {hasInsightPublicationTime,isInsightReportCurrent,withinInsightHistoryWindow,pruneInsightRegistry} from './insightRetention.js';
import policy from '../../config/insight_editorial_policy.json';
import {readHazardScope} from '../insight/src/cluster/episodeReference.ts';
import {readScopedReferences} from '../insight/src/cluster/scopedReferences.js';
import {catalogParents} from './insightEventCatalog.js';
import {qualifiedThreadKey,assignStoryThreads,indexStoryThreads} from './insightStoryThread.js';
const STORAGE_KEY='insight_pipeline_cache_story_registry';
const unique=values=>[...new Set(values.filter(Boolean))];
const get=(result,id)=>result?.storiesById instanceof Map?result.storiesById.get(id):result?.storiesById?.[id];
// Historical associations reuse the occurrence engine's scoped thread keys.
 // They never carry occurrence IDs across disjoint reports or through a chain.
 function sourceReference(row,key,archive=false){
  try{
   const url=new URL(row.canonicalUrl||row.url);
   if(!/^https?:$/.test(url.protocol)||url.username||url.password||!hasInsightPublicationTime(row))return null;
   return {key,reportId:row.id,url:url.href,title:row.title,publisher:row.source||row.sourceGroup||null,sourceGroup:row.sourceGroup,sourceDistributionType:row.sourceDistributionType,publishedAt:Number(row.publishedAt),eventDate:row.eventDate,eventOccurrenceId:row.eventOccurrenceId,incidentId:row.incidentId,...(archive?{excerpt:String(row.summary||row.excerpt||'').slice(0,historyPolicy.maxSourceExcerptChars),timestampConfidence:row.timestampConfidence,publishedAtSource:row.publishedAtSource,status:row.status,expiresAt:row.expiresAt,expiryAt:row.expiryAt}:{}),...(row.occurrenceAnchorId?{occurrenceAnchorId:row.occurrenceAnchorId}:{})};
  }catch{return null;}
 }
 function scopeReferences(members,reference){
  const found=new Map();
  for(const row of members){
   // Broad site/wildlife heuristics may be useful in an edition, but do not
   // carry them into a month of historical links. Keep explicit scoped keys.
   const keys=readScopedReferences(row).thread.filter(key=>policy.storyHistoryReferenceFamilies.includes(key.split(':')[0])||key.startsWith('wildlife-search-site-species:')||key.startsWith('named-twin-hazard:')||key.startsWith('tribunal-disclosure-order:'));
   const hazards=readHazardScope(row.title||'',new Set());
   const published=Number(row.publishedAt);
   // Season qualification bounds a named hazard reference; compound reports
   // remain separate, and this key is a related link, never occurrence proof.
   if(!hazards.compound&&hazards.names.size===1&&Number.isFinite(published)&&published>0){
    keys.push('named-hazard:'+new Date(published).getUTCFullYear()+'|'+[...hazards.names][0]);
   }
   for(const key of keys){
    const ref=reference(row,key);
    const identityKey=qualifiedThreadKey(key,row),indexKey=identityKey||key;
    if(ref&&!found.has(indexKey))found.set(indexKey,{...ref,identityKey});
   }
  }
  return [...found.values()];
 }
function edition(result,observedAt,archive=false){
 // Preserve actual cross-parent typed thread edges from the existing engine.
 // Only the directed source anchor is indexed; related-only edges never
 // become thread identity and expired witnesses cannot carry continuity.
 const directLinks=new Map(),references=new WeakMap();
 // Edition-local reuse: parse source URL and publication authority once.
 const reference=(row,key)=>{
  if(!references.has(row))references.set(row,sourceReference(row,null,archive));
  const base=references.get(row);
  return base&&key!==null?{...base,key}:base;
 };
 const eligible=row=>isInsightReportCurrent(row,observedAt)&&!result.excludedEvidence?.has?.(row.id)&&(!result.eligibleStoryIds?.has||result.eligibleStoryIds.has(row.id));
 const witness=(left,right)=>{
  if(!eligible(left)||!eligible(right)||left.id===right.id)return null;
  const current=reference(left,null),other=reference(right,null);
  return current&&other?{key:'id:'+right.id,current,other,observedAt}:null;
 };
 for(const link of result?.relatedOccurrences||[]){
  if(link.relation!=='thread'||link.leftParentId===link.rightParentId)continue;
  const left=get(result,link.leftId),right=get(result,link.rightId);
  if(!left||!right||left.parentId!==link.leftParentId||right.parentId!==link.rightParentId)continue;
  const edge=witness(left,right);if(!edge)continue;
  if(!directLinks.has(link.leftParentId))directLinks.set(link.leftParentId,[]);
  directLinks.get(link.leftParentId).push(edge);
 }
 return catalogParents(result).flatMap(parent=>{
  const members=unique([...(parent.clusterStoryIds||[]),...(parent.childStoryIds||[])]).map(id=>get(result,id)).filter(row=>isInsightReportCurrent(row,observedAt));
  const keyObservations=members.flatMap(row=>['id:'+row.id,...(row.canonicalUrl?['url:'+row.canonicalUrl]:[])].map(key=>({key,publishedAt:Number(row.publishedAt),observedAt})));
  const keys=unique(keyObservations.map(row=>row.key));
  const hidden=new Set(parent.hiddenDuplicateIds||[]);
  const sourceRows=members.filter(row=>!hidden.has(row.id)&&eligible(row));
  const memberIds=new Set(sourceRows.map(row=>row.id));
  const threadWitnesses=[...sourceRows.flatMap(row=>{
   const ref=row.threadReference,anchor=ref?.relation==='thread'?get(result,ref.anchorReportId):null;
   const edge=anchor?witness(row,anchor):null;
   return edge?[edge]:[];
  }),...(directLinks.get(parent.parentId)||[]).filter(edge=>memberIds.has(edge.current.reportId))];
  const refs=unique(threadWitnesses.map(edge=>edge.key));
  const lead=sourceRows.find(row=>row.title===parent.canonicalHeadline);
  let source=lead?reference(lead,null):null;
  if(!source)for(const row of sourceRows){source=reference(row,null);if(source)break;}
  // Only explicit same-occurrence siblings may replace a representative after expiry.
  const memberSources=source?.occurrenceAnchorId?sourceRows.filter(row=>row.occurrenceAnchorId===source.occurrenceAnchorId).map(row=>reference(row,null)).filter(Boolean):[];
  return source?[{parentId:parent.parentId,keys,keyObservations,refs,threadWitnesses,scopeReferences:scopeReferences(members,reference),source,memberSources,headline:source.title,observedAt}]:[];
 });
}
const addIndex=(map,key,id)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(id);};
const recordKey=row=>encodeURIComponent(row.parentId)+'|'+encodeURIComponent(row.keys.find(key=>key.startsWith('id:'))||'');
/** Compact continuity metadata piggybacks on the existing edition cache.
 * Only unique one-to-one source identity carries an ID forward. Thread edges
 * connect distinct occurrences, never merge them or become factual chronology. */
export function reconcileStoryRegistry(result,previous,observedAt,{historyHours}={}){
 const archive=historyHours===INSIGHT_HISTORY_HOURS;
 const within=(stamp,reference)=>withinInsightHistoryWindow(stamp,reference,archive?INSIGHT_HISTORY_HOURS:INSIGHT_RETENTION_HOURS);
 const stamp=Number(observedAt)||0;
 const now=edition(result,stamp,archive);
 const allRows=result?.storiesById instanceof Map?[...result.storiesById.values()]:Object.values(result?.storiesById||{});
 const hidden=new Set(catalogParents(result).flatMap(parent=>parent.hiddenDuplicateIds||[]));
 const currentSources=archive?allRows.filter(row=>!hidden.has(row.id)&&isInsightReportCurrent(row,stamp)&&!result.excludedEvidence?.has?.(row.id)&&(!result.eligibleStoryIds?.has||result.eligibleStoryIds.has(row.id))).map(row=>({source:sourceReference(row,null,true),observedAt:stamp})):[];
 const invalidUrls=new Set(allRows.filter(row=>/^(withdrawn|removed|expired|retracted)$/i.test(String(row.status||''))||result.excludedEvidence?.has?.(row.id)).map(row=>newsUrl(row)));
 const priorRegistry=previous?.storyRegistry;
 const priorSources=priorRegistry?.indexedSources??(priorRegistry?.records||[]).filter(row=>!row.retiredAmbiguous).flatMap(row=>[{source:row.source,observedAt:row.observedAt},...(row.sourceObservations||[]),...(row.observations||[])]);
 const indexedSources=archive?reconcileHistoricalSources(priorSources,currentSources,stamp,historyHours,invalidUrls):[];
 const previousRecords=previous?.storyRegistry?.records||
  edition(previous,Number(previous?.sourceSnapshotTs)||0,archive).map(row=>({...row,id:'story:'+recordKey(row),history:[],linked:[]}));
 const old=pruneInsightRegistry({records:previousRecords,active:previous?.storyRegistry?.active||[],...(archive?{historyHours}: {})},stamp).records;
 const index=new Map(),byId=new Map(old.map(row=>[row.id,row]));
 for(const row of old)if(!row.retiredAmbiguous)for(const key of row.keys)addIndex(index,key,row.id);
 const matched=now.map(row=>unique(row.keys.flatMap(key=>[...(index.get(key)||[])])));
 const claims=new Map();matched.forEach((ids,i)=>ids.forEach(id=>addIndex(claims,id,i)));
 const used=new Set(),records=now.map((row,i)=>{
  const candidates=matched[i],prior=candidates.length===1&&claims.get(candidates[0])?.size===1?byId.get(candidates[0]):null;
  const id=prior?.id||'story:'+recordKey(row)+'@'+stamp;
  if(prior)used.add(prior.id);
  const history=prior?[...(prior.history||[])]:[];
  if(prior&&prior.headline&&prior.headline!==row.headline)history.push({headline:prior.headline,observedAt:prior.observedAt,source:prior.source});
  const observations=[...(prior?.observations||[])];
  if(prior?.source&&(prior.source.url!==row.source?.url||prior.source.title!==row.source?.title)&&(!observations.length||observations.at(-1).source?.url!==prior.source.url||observations.at(-1).source?.title!==prior.source.title)){
   observations.push({observedAt:prior.observedAt,source:prior.source});
  }
  const priorKeys=new Map((prior?.keyObservations||[]).filter(item=>within(item.publishedAt,stamp)&&within(item.observedAt,stamp)).map(item=>[item.key,item]));
  for(const item of row.keyObservations)priorKeys.set(item.key,item);
  const historical=Array.from(priorKeys.values()).filter(item=>!row.keys.includes(item.key)).sort((a,b)=>b.publishedAt-a.publishedAt).slice(0,policy.storyHistoryMaxEntries);
  const keyObservations=[...row.keyObservations,...historical],historicalKeys=historical.map(item=>item.key);
  // Carry member evidence only when the representative occurrence itself shares
  // an original URL. A coarse parent overlap cannot authorize sibling history.
  const oldUrls=new Set((prior?.memberSources||[]).map(s=>s.url));
  const sameOccurrence=Boolean(prior&&row.memberSources.some(s=>oldUrls.has(s.url)));
  const sourceObservations=archive?[...new Map([...row.memberSources.map(source=>({source,observedAt:stamp})),...(sameOccurrence?(prior.memberSources||[]).map(source=>({source,observedAt:prior.observedAt})):[]),...(sameOccurrence?(prior.sourceObservations||[]):[])] .sort((a,b)=>b.observedAt-a.observedAt).map(item=>[JSON.stringify([item.source.url,item.source.title,item.source.excerpt]),item])).values()].filter(item=>within(item.source.publishedAt,stamp)&&within(item.observedAt,stamp)).sort((a,b)=>b.source.publishedAt-a.source.publishedAt).slice(0,policy.storyHistoryMaxEntries):[];
  return {...row,...(archive?{sourceObservations}:{}),id,firstObservedAt:prior?.firstObservedAt||prior?.observedAt||stamp,observations:observations.slice(-policy.storyHistoryMaxEntries),keyObservations,historicalKeys,history:history.slice(-policy.storyHistoryMaxEntries),linked:[],linkEvidence:[],predecessors:prior?(prior.predecessors||[]):candidates,continuity:prior?'retained':candidates.length?'ambiguous':'new'};
 });
 const activeIndex=new Map(),scopeIndex=new Map(),historicalIndex=new Map();
 for(const row of old)if(!row.retiredAmbiguous)for(const key of row.historicalKeys||[])addIndex(historicalIndex,key,row.id);
 // Index only a record's own source references, never its neighbors' keys.
 for(const row of [...old.filter(row=>!row.retiredAmbiguous),...records])for(const ref of row.scopeReferences||[])addIndex(scopeIndex,ref.key,row.id);
 const sourceRecords=new Map([...old,...records].map(row=>[row.id,row]));
 for(const row of records)for(const key of row.keys)addIndex(activeIndex,key,row.id);
 for(const row of records){
  const linked=new Set();
  for(const key of row.refs){
   const active=activeIndex.get(key),historic=index.get(key);
   const candidates=active?.size?active:historic?.size?historic:historicalIndex.get(key);
   if(candidates?.size===1)for(const id of candidates)if(id!==row.id)linked.add(id);
  }
  const prior=byId.get(row.id);
  for(const id of prior?.linked||[])if(id!==row.id)linked.add(id);
  const evidence=[];
  for(const ref of row.scopeReferences||[]){
   for(const otherId of scopeIndex.get(ref.key)||[]){
    if(otherId===row.id||row.predecessors.includes(otherId))continue;
    const other=sourceRecords.get(otherId);
    if(!other||other.retiredAmbiguous||other.observedAt>stamp)continue;
    // A source shared by two current clusters is not a new historic relation.
    if(other.keys.some(key=>row.keys.includes(key)))continue;
    const earlier=(other.scopeReferences||[]).find(item=>item.key===ref.key&&(!ref.identityKey||!item.identityKey||item.identityKey===ref.identityKey));
    if(!earlier||earlier.url===ref.url)continue;
    if(ref.identityKey&&earlier.identityKey&&ref.identityKey!==earlier.identityKey)continue;
    evidence.push({id:otherId,key:ref.key,current:ref,other:earlier});
   }
  }
  // Only source-backed, bounded direct edges; no topic/transitive closure.
  const selected=evidence.sort((a,b)=>(sourceRecords.get(b.id)?.observedAt||0)-(sourceRecords.get(a.id)?.observedAt||0)||a.id.localeCompare(b.id)).slice(0,policy.storyHistoryMaxEntries);
  row.linkEvidence=selected;
  for(const item of selected)linked.add(item.id);
  row.linked=[...linked].slice(0,policy.storyHistoryMaxEntries);
 }
 // Keep inactive historical entries only inside the configured horizon. Do not
 // duplicate a current record or let a retired split reattach by ambiguous key.
 const retired=old.filter(row=>!used.has(row.id)).map(row=>claims.has(row.id)?{...row,retiredAmbiguous:true}:row).sort((a,b)=>b.observedAt-a.observedAt).slice(0,policy.storyHistoryMaxRetiredRecords);
 const all=[...records,...retired];
 const known=new Set(all.map(row=>row.id));
 for(const row of records){row.linked=row.linked.filter(id=>known.has(id));row.linkEvidence=row.linkEvidence.filter(item=>row.linked.includes(item.id));}
 return {version:1,...(archive?{historyHours,indexedSources}:{}),observedAt:stamp,records:assignStoryThreads(all,old,records.map(row=>row.id)),active:records.map(row=>[row.parentId,row.id])};
}
export function attachStoryRegistry(result,previous,observedAt){
 if(!result||!Array.isArray(result.parents)||!result.parents.length)return result;
 return {...result,storyRegistry:reconcileStoryRegistry(result,previous,observedAt,{historyHours:INSIGHT_HISTORY_HOURS})};
}
export function storyRegistryIndex(result){
 const raw=result?.storyRegistry;
 const cleaned=pruneInsightRegistry(raw,result?.retentionReferenceMs??raw?.observedAt??result?.ranAt);
 const registry=cleaned?{...cleaned,records:assignStoryThreads(cleaned.records,cleaned.records,cleaned.active.map(([,id])=>id))}:null;
 const records=new Map((registry?.records||[]).map(row=>[row.id,row]));
 const threads=indexStoryThreads(registry);
 const parentByRecord=new Map((registry?.active||[]).map(([parent,id])=>[id,parent]));
 // Directed engine witnesses retain their original orientation in storage.
 // Reading is reciprocal, but never transitive or a new occurrence identity.
 const direct=new Map();
 const add=(from,to,witness)=>{
  if(!direct.has(from))direct.set(from,new Map());
  const peers=direct.get(from);
  if(!peers.has(to))peers.set(to,[]);
  peers.get(to).push(witness);
 };
 for(const row of records.values()){
  if(row.retiredAmbiguous)continue;
  for(const id of row.linked||[]){
   const other=records.get(id);
   if(!other||other.retiredAmbiguous)continue;
   const keys=new Set([...(other.keys||[]),...(other.historicalKeys||[])]);
   for(const edge of row.threadWitnesses||[]){
    if(!keys.has(edge.key))continue;
    add(row.id,id,{id,key:edge.key,current:edge.current,other:edge.other});
    add(id,row.id,{id:row.id,key:'id:'+edge.current.reportId,current:edge.other,other:edge.current});
   }
  }
 }
 return new Map((registry?.active||[]).flatMap(([parent,id])=>{
  const row=records.get(id);if(!row)return [];
  const peers=direct.get(id);
  const linkedIds=unique([...(row.linked||[]),...(peers?.keys()||[])]);
  return [[parent,{id:row.id,historyHours:registry.historyHours,sourceObservations:row.sourceObservations||[],thread:threads.get(row.threadId)||null,threadAmbiguous:row.threadAmbiguous||false,history:row.history||[],observations:row.observations||[],firstObservedAt:row.firstObservedAt||row.observedAt,continuity:row.continuity,
    linked:linkedIds.map(key=>records.get(key)).filter(Boolean).map(({id,headline,observedAt,source,observations,sourceObservations})=>({id,parentId:parentByRecord.get(id)||null,headline,observedAt,source,observations:observations||[],sourceObservations:sourceObservations||[],evidence:[...(row.linkEvidence||[]).filter(item=>item.id===id),...(peers?.get(id)||[])]})),predecessors:(row.predecessors||[]).map(key=>records.get(key)).filter(Boolean).map(({id,headline,observedAt})=>({id,headline,observedAt}))}]];
 }));
}


// Bounded continuity metadata in the existing presentation storage.
function usableRegistry(value){
 return value?.version===1&&Number.isFinite(value.observedAt)&&Array.isArray(value.records)&&
   Array.isArray(value.active)&&value.records.every(row=>row&&typeof row.id==='string'&&Array.isArray(row.keys)&&Array.isArray(row.history)&&Array.isArray(row.linked));
}
export function readStoredStoryRegistry(now=Date.now()){
 try{const value=decodeInsightRegistry(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY)||'null'));if(!usableRegistry(value))return null;const clean=pruneInsightRegistry(value,now);if(JSON.stringify(clean)!==JSON.stringify(value))globalThis.localStorage?.setItem(STORAGE_KEY,JSON.stringify(encodeInsightRegistry(clean)));return clean;}catch{return null;}
}
export function storeStoryRegistry(value){
 if(!usableRegistry(value))return false;
 try{
  const storage=globalThis.localStorage;if(!storage)return false;
  const prior=readStoredStoryRegistry();
  if(prior&&prior.observedAt>value.observedAt)return false;
  storage.setItem(STORAGE_KEY,JSON.stringify(encodeInsightRegistry(pruneInsightRegistry(value,Date.now()))));return true;
 }catch{return false;}
}
export function chooseStoryHistory(previous,published,observedAt){
 const candidates=[previous?.storyRegistry,published,readStoredStoryRegistry()].map(decodeInsightRegistry).filter(value=>usableRegistry(value)&&value.observedAt<=observedAt).map(value=>pruneInsightRegistry(value,observedAt));
 candidates.sort((a,b)=>b.observedAt-a.observedAt);
 return candidates.length?{...previous,storyRegistry:candidates[0]}:previous;
}
