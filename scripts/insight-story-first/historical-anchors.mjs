// Historical candidate authority; an anchor carries its own actual rank clock.
export function historicalAnchors(ledger,currentAnchors,newsUrl){
 const current=new Map(currentAnchors.map(a=>[newsUrl(a.story),a]));
 const all=new Map();
 for(const edition of ledger.editions)for(const row of edition.rows){
  const entry={url:row.url,rank:row.rank,rankedAt:edition.rankedAt,sourceSnapshotHash:edition.sourceSnapshotHash,provenance:edition.provenance};
  const prior=all.get(row.url);
  if(!prior||entry.rankedAt>prior.rankedAt)all.set(row.url,{...entry,story:current.get(row.url)?.story||row.source||{url:row.url}});
 }
 // A missing/conflicting current observation is not a dated rank witness.
 return [...all.values()].sort((a,b)=>b.rankedAt-a.rankedAt||a.rank-b.rank||a.url.localeCompare(b.url));
}
export function editorialEvidence(days){
 const contributions=new Map();
 for(const day of days)for(const angle of day.angles)for(const item of angle.contributions){
  const valid=item.sourceStatements?.some(t=>t.text===item.text&&item.sources.some(s=>s.url===t.url&&s.publishedAt===t.publishedAt));
  if(valid)contributions.set(item.key,{key:item.key,day:day.day,typed:Boolean(item.typedStatements?.length)||item.key.startsWith('["typed",')});
 }
 return {contributions:contributions.size,typed:[...contributions.values()].filter(x=>x.typed).length,days:new Set([...contributions.values()].map(x=>x.day)).size};
}
// Weighted producer score when present; legacy evidence order breaks ties.
export function compareEditorial(a,b){
 const x=a.detail,y=b.detail;
 const best=d=>Math.min(...d.historicalRankEvidence.map(r=>r.rank));
 return (Number.isFinite(x.editorialScore?.score)&&Number.isFinite(y.editorialScore?.score)?y.editorialScore.score-x.editorialScore.score:0)||
 y.knowledgeState.reportedDifferenceCount-x.knowledgeState.reportedDifferenceCount||
 (y.knowledgeState.distinctPerspectives?.length||0)-(x.knowledgeState.distinctPerspectives?.length||0)||
 y.editorialEvidence.days-x.editorialEvidence.days||
 y.editorialEvidence.typed-x.editorialEvidence.typed||
 best(x)-best(y)||y.editorialEvidence.contributions-x.editorialEvidence.contributions||
 x.id.localeCompare(y.id);
}
