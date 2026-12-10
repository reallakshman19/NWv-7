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
export function reportKind(story) {
  const angle = story.angle;
  if (story.correctionMarker || angle === 'correction') return 'correction';
  if (angle === 'opinion_editorial') return 'opinion';
  if (angle === 'expert_analysis' || story.temporalTier === 'analysis') return 'analysis';
  if (angle === 'background_context' || story.evolutionRole === 'background_context') return 'context';
  if (angle === 'base_report' || story.evolutionRole === 'first_report' || story.evolutionRole === 'corroboration') return 'report';
  if (angle && angle !== 'unknown') return 'reported perspective';
  return 'unclassified';
}
export const INSIGHT_LANES = [
  {id:'briefing',label:'Briefing'},
  {id:'developments',label:'Developments'},
  {id:'context',label:'Analysis & context'},
  {id:'all',label:'All events'},
];
// A query or facet opens full discovery, never silently restricts search to
// the featured frontier. Development membership uses attributed transitions.
export function selectInsightLane(events, lane, hasFacet, briefingMode='featured') {
  if (lane === 'developments') return events.filter(event => event.development || event.correction);
  if (lane === 'context') return events.filter(event => event.reportKinds.some(kind => ['analysis','opinion','context'].includes(kind)));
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
      const event=pool[i],key=event.categories[0]||null;
      const cost=event.rank+(key?(topics.get(key)||0)*count:0);
      if(cost<bestCost){best=i;bestCost=cost;}
    }
    const [event]=pool.splice(best,1);selected.push(event);
    const key=event.categories[0];if(key)topics.set(key,(topics.get(key)||0)+1);
  }
  return selected;
}
export function relatedEventIndex(result) {
  const index=new Map();
  for(const link of result?.relatedOccurrences||[]){
    for(const [id,otherId] of [[link.leftParentId,link.rightParentId],[link.rightParentId,link.leftParentId]]){
      if(!index.has(id))index.set(id,[]);
      index.get(id).push({id:otherId,reason:link.reason});
    }
  }
  return index;
}
