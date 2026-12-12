import {INSIGHT_HISTORY_MS} from './insightHistoryPolicy.js';
import {INSIGHT_RETENTION_MS,isInsightReportCurrent,pruneInsightRevisions,pruneInsightRegistry} from './insightRetention.js';
const array=value=>Array.isArray(value)?value:[];
const entries=value=>value instanceof Map?[...value]:Object.entries(value||{});
const unique=values=>[...new Set(values.filter(Boolean))];
// Expiry is a data/presentation operation, not a quality gate. Keep current
// siblings and their original wording when an older report expires.
export function pruneInsightResult(result,now){
 if(!result)return result;
 const original=entries(result.storiesById);
 const stories=new Map(original.filter(([,row])=>isInsightReportCurrent(row,now)).map(([id,row])=>[id,pruneInsightRevisions(row,now)]));
 const alive=id=>stories.has(id),changedParents=new Set();
 const parents=rows=>array(rows).flatMap(parent=>{
  const clusterStoryIds=array(parent.clusterStoryIds).filter(alive),childStoryIds=array(parent.childStoryIds).filter(alive),hiddenDuplicateIds=array(parent.hiddenDuplicateIds).filter(alive);
  const visible=unique([...clusterStoryIds,...childStoryIds]).filter(id=>!hiddenDuplicateIds.includes(id)&&!result.excludedEvidence?.has?.(id)&&(!result.eligibleStoryIds?.has||result.eligibleStoryIds.has(id))).map(id=>stories.get(id));
  if(!visible.length){changedParents.add(parent.parentId);return [];}
  const changed=clusterStoryIds.length!==array(parent.clusterStoryIds).length||childStoryIds.length!==array(parent.childStoryIds).length||hiddenDuplicateIds.length!==array(parent.hiddenDuplicateIds).length;
  if(!changed)return [parent];
  changedParents.add(parent.parentId);
  const lead=visible.find(row=>row.title===parent.canonicalHeadline)||visible.slice().sort((a,b)=>b.publishedAt-a.publishedAt||String(a.id).localeCompare(String(b.id)))[0];
  return [{...parent,clusterStoryIds,childStoryIds,hiddenDuplicateIds,canonicalHeadline:lead.title,canonicalSummary:lead.summary||'',
    keyEntities:unique(visible.flatMap(row=>[...(row.entities?.people||[]),...(row.entities?.orgs||[]),...(row.entities?.products||[])])),keyPlaces:unique(visible.flatMap(row=>row.entities?.places||[])),keyVerbs:unique(visible.flatMap(row=>row.verbs||[])),keyNumbers:unique(visible.flatMap(row=>row.numbers||[])),
    firstSeenAt:Math.min(...visible.map(row=>row.publishedAt)),latestSeenAt:Math.max(...visible.map(row=>row.publishedAt)),
    debug:parent.debug?{...parent.debug,clusterSize:clusterStoryIds.length,hiddenCount:hiddenDuplicateIds.length,replacements:[],representativeDiagnostics:undefined}:parent.debug}];
 });
 const featured=parents(result.parents),ranked=parents(result.rankedParents);
 const retainedParents=new Map([...ranked,...featured].map(row=>[row.parentId,row]));
 const known=new Set(retainedParents.keys());
 const memberIndex=new Map([...retainedParents].map(([id,parent])=>[id,new Set([...array(parent.clusterStoryIds),...array(parent.childStoryIds)].filter(member=>!array(parent.hiddenDuplicateIds).includes(member)&&!result.excludedEvidence?.has?.(member)&&(!result.eligibleStoryIds?.has||result.eligibleStoryIds.has(member))))]));
 // Preserve a direct edge only while both original eligible members remain.
 // Expiry of an unrelated sibling must not erase a genuine retained relationship.
 const retainedEdge=edge=>memberIndex.get(edge.leftParentId)?.has(edge.leftId)&&memberIndex.get(edge.rightParentId)?.has(edge.rightId)&&alive(edge.leftId)&&alive(edge.rightId);
 for(const [id,row] of stories){
  const ref=row.threadReference;
  if(ref?.anchorReportId&&!alive(ref.anchorReportId))stories.set(id,{...row,threadReference:undefined});
 }
 const aliases=rows=>array(rows).filter(row=>known.has(row.parentId)&&isInsightReportCurrent(row.story,now)).map(row=>({...row,story:pruneInsightRevisions(row.story,now)}));
 const set=value=>value instanceof Set?new Set([...value].filter(alive)):value;
 return {...result,parents:featured,...(Array.isArray(result.rankedParents)?{rankedParents:ranked}:{}),storiesById:stories,retentionReferenceMs:now,
  relatedOccurrences:array(result.relatedOccurrences).filter(retainedEdge),
  internalThreadWitnesses:array(result.internalThreadWitnesses).filter(retainedEdge),
  reportLineage:aliases(result.reportLineage),excludedReports:aliases(result.excludedReports),
  hiddenIds:set(result.hiddenIds),eligibleStoryIds:set(result.eligibleStoryIds),
  excludedEvidence:result.excludedEvidence instanceof Map?new Map([...result.excludedEvidence].filter(([id])=>alive(id))):result.excludedEvidence,
  editorialEvidenceById:result.editorialEvidenceById?Object.fromEntries(Object.entries(result.editorialEvidenceById).filter(([id])=>alive(id))):undefined,
  storyRegistry:pruneInsightRegistry(result.storyRegistry,now),
  // Retained ranking scores remain the previous engine scores until refresh.
  retentionPruned:original.length!==stories.size||changedParents.size>0||Boolean(result.retentionPruned)
 };
}
export function nextInsightExpiry(result,now){
 let next=Infinity;
 let horizon=INSIGHT_RETENTION_MS;
 const time=value=>{const n=Number(value),expiry=n+horizon+1;if(Number.isFinite(n)&&n>0&&expiry>now)next=Math.min(next,expiry);};
 const source=row=>{time(row?.publishedAt);for(const item of array(row?.revisionHistory)){time(item.publishedAt);time(item.observedAt);time(item.replacedAt);}};
 for(const [,row] of entries(result?.storiesById))source(row);
 for(const row of [...array(result?.reportLineage),...array(result?.excludedReports)])source(row.story);
 if(result?.storyRegistry?.historyHours)horizon=INSIGHT_HISTORY_MS;
 for(const item of array(result?.storyRegistry?.indexedSources)){source(item.source);time(item.observedAt);}
 for(const row of array(result?.storyRegistry?.records)){source(row.source);for(const member of array(row.memberSources))source(member);time(row.observedAt);time(row.firstObservedAt);for(const item of [...array(row.observations),...array(row.sourceObservations)]){source(item.source);time(item.observedAt);}for(const item of array(row.keyObservations)){time(item.publishedAt);time(item.observedAt);}for(const ref of array(row.scopeReferences))source(ref);for(const edge of array(row.linkEvidence)){source(edge.current);source(edge.other);}for(const edge of array(row.threadWitnesses)){source(edge.current);source(edge.other);time(edge.observedAt);}}
 return next;
}
