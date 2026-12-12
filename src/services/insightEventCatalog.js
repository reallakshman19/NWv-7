import {classifyReportingKind,CONTEXT_KINDS} from "./insightNewsFacets.js";
// One catalog over the existing event result, not another acquisition or ranker.
// Legacy featured parents take precedence after existing runtime repair/recovery.
export function catalogParents(result) {
  const parents = Array.isArray(result?.parents) ? result.parents : [];
  const ranked = Array.isArray(result?.rankedParents) ? result.rankedParents : [];
  const featured = new Map(parents.map(parent => [parent.parentId,parent]));
  return [...parents,...ranked.filter(row=>!featured.has(row.parentId))];
}
export function groupResolvedLineage(result) {
  const grouped = new Map();
  for (const row of result?.reportLineage || []) {
    if (row.state !== 'resolved' || !row.parentId || !row.story || row.id === row.survivorId) continue;
    if (!grouped.has(row.parentId)) grouped.set(row.parentId, []);
    grouped.get(row.parentId).push(row);
  }
  return grouped;
}
// Classification is source/engine-evidence based. A source label never proves a
// factual update, and unknown reporting kind stays unknown rather than invented.
export const reportKind=classifyReportingKind;
export const INSIGHT_LANES = [
  {id:'briefing',label:'Briefing'},
  {id:'stories',label:'Developing stories'},
  {id:'developments',label:'Developments'},
  {id:'context',label:'Analysis & context'},
  {id:'revisions',label:'Article revisions'},
  {id:'all',label:'All events'},
];
// A query or facet opens full discovery, never silently restricts search to
// the featured frontier. Development membership uses attributed transitions.
export function selectInsightLane(events, lane, hasFacet, briefingMode='featured') {
  if(lane==='stories'){
    const candidates=events.filter(event=>event.continuity?.thread?.occurrences.length>1||event.continuity?.linked.length>0||event.referenceCount>0);
    if(hasFacet)return candidates;
    const seen=new Set();return candidates.filter(event=>{const thread=event.continuity?.thread;if(!thread||thread.occurrences.length<2)return true;if(seen.has(thread.id))return false;seen.add(thread.id);return true;});
  }
  if (lane === 'developments') return events.filter(event => event.development || event.correction || event.reportedChanges?.length);
  if (lane === 'context') return events.filter(event => event.reportKinds.some(kind => CONTEXT_KINDS.includes(kind)));
  if (lane === 'revisions') return events.filter(event => event.revisionCount>0);
  if (lane === 'briefing' && !hasFacet) return briefingMode==='balanced'?balancedBriefing(events):events.filter(event => event.featured);
  return events;
}

/** Soft diversity: use the existing rank as the base, never hide the highest
 * ranked event, and derive the repetition penalty from the selected list size.
 * Unknown topics carry no penalty. Reader can select engine order instead. */
export function balancedBriefing(events) {
  const count=events.filter(event=>event.featured).length;
  const pool=events.filter(event=>!event.contextOnly).map(event=>event);
  if(pool.length<count)for(const event of events)if(event.contextOnly)pool.push(event);
  const selected=[],topics=new Map();
  while(selected.length<count&&pool.length){
    let best=0,bestCost=Infinity;
    for(let i=0;i<pool.length;i++){
      const event=pool[i],keys=(event.topics||event.categories).filter(key=>key!=='Unclassified');
      const repeat=keys.length?Math.min(...keys.map(key=>topics.get(key)||0)):0;
      const cost=event.rank+repeat*count;
      if(cost<bestCost){best=i;bestCost=cost;}
    }
    const [event]=pool.splice(best,1);selected.push(event);
    for(const key of selected.at(-1).topics||selected.at(-1).categories)if(key!=='Unclassified')topics.set(key,(topics.get(key)||0)+1);
  }
  return selected;
}
export function internalThreadWitnessIndex(result){
 const index=new Map();
 for(const link of result?.internalThreadWitnesses||[]){
  if(link.relation!=='thread'||link.leftParentId!==link.rightParentId||link.leftId===link.rightId)continue;
  if(!index.has(link.leftParentId))index.set(link.leftParentId,[]);
  index.get(link.leftParentId).push({localId:link.leftId,peerId:link.rightId,reason:link.reason,evidence:link.evidence||[]});
 }
 return index;
}
export function relatedEventIndex(result) {
  const index=new Map();
  for(const link of result?.relatedOccurrences||[]){
    if(link.leftParentId===link.rightParentId)continue;
    for(const [id,otherId] of [[link.leftParentId,link.rightParentId],[link.rightParentId,link.leftParentId]]){
      if(!index.has(id))index.set(id,[]);
      const links=index.get(id),existing=links.find(row=>row.id===otherId);
      const witness=link.relation==='thread'?{localId:id===link.leftParentId?link.leftId:link.rightId,peerId:id===link.leftParentId?link.rightId:link.leftId}:null;
      const next={id:otherId,reason:link.reason,relation:link.relation||'related',witnesses:witness?[witness]:[]};
      if(!existing)links.push(next);else if(next.relation==='thread'){
        if(existing.relation!=='thread')Object.assign(existing,next);
        else if(witness&&!existing.witnesses.some(row=>row.localId===witness.localId&&row.peerId===witness.peerId))existing.witnesses.push(witness);
      }
    }
  }
  return index;
}
