// Publish disjoint, source-supported cores, not entire provisional episodes.
export function publicationEpisodeCores(episodes,candidates) {
 const byAnchor=new Map(candidates.map(c=>[c.anchorUrl,c])),claims=new Map(),cores=[];
 for(const episode of episodes){
  const known=new Set(episode.anchorUrls);
  for(const group of episode.verifiedAnchorGroups??[]){
   const urls=[...new Set(group)].filter(u=>known.has(u)&&byAnchor.has(u)).sort();
   if(urls.length<2)continue;
   const key=JSON.stringify(urls);
   if(cores.some(c=>c.key===key))continue;
   for(const u of urls)claims.set(u,(claims.get(u)??0)+1);
   cores.push({key,urls});
  }
 }
 // Ambiguous assignments remain unresolved; never choose a core by rank.
 return cores.flatMap(({urls})=>{
  const anchorUrls=urls.filter(u=>claims.get(u)===1);
  if(anchorUrls.length<2)return [];
  const members=anchorUrls.map(u=>byAnchor.get(u));
  return [{anchorUrls,verifiedAnchorUrls:anchorUrls,candidateIds:members.map(c=>c.id),
   sourceUrls:[...new Set(members.flatMap(c=>c.memberUrls))].sort()}];
 });
}

// Parent-incident identity is a presentation overlay, not permission to union claims.
export function applyIncidentAuthority(ranked, registry, {retainUnverifiedCompanions=false}={}) {
 const byUrl=new Map(), ambiguous=new Set();
 for(const e of registry?.active??[]){
  if(typeof e.id!=='string'||!e.id||!Array.isArray(e.verifiedAnchorUrls)||e.verifiedAnchorUrls.length<2)continue;
  const active=new Set(e.anchorUrls);
  for(const url of e.verifiedAnchorUrls){
   if(!active.has(url))continue;
   if(byUrl.has(url)&&byUrl.get(url)!==e.id)ambiguous.add(url);
   else byUrl.set(url,e.id);
  }
 }
 for(const url of ambiguous)byUrl.delete(url);
 const legacyKey=row=>row.issueGroup||row.id;
 const originalGroups=new Map(), witnessed=new Map(), rowAnchors=new Map();
 for(const row of ranked){
  const group=legacyKey(row);
  if(!originalGroups.has(group))originalGroups.set(group,[]);
  originalGroups.get(group).push(row);
  const anchors=[...new Set([row.anchorUrl,...(row.rankAnchors??[]).map(a=>a.url)].filter(Boolean))];
  rowAnchors.set(row,anchors);
  const id=byUrl.get(anchors[0]);
  if(id&&anchors.every(u=>byUrl.get(u)===id))witnessed.set(row,id);
 }
 // Apply authority to whole existing groups, never move individual rows out.
 // A partial vote is not proof about the unverified reports, and a split vote
 // must not make an existing card a bridge between distinct episodes.
 const eligible=new Map(), companionRows=new Set(), reserved=new Set(ranked.map(row=>row.id));
 const canKeepCompanion=(row,lead)=>{
  const anchors=rowAnchors.get(row);
  if(!anchors.length||anchors.some(url=>byUrl.has(url)||ambiguous.has(url)))return false;
  const a=new Set(row.memberUrls??[]),b=new Set(lead.memberUrls??[]);
  const shared=[...a].filter(url=>b.has(url));
  return shared.length>=3&&shared.length*2>=a.size&&shared.length*2>=b.size;
 };
 let heldLegacyGroups=0;
 for(const [key,rows] of originalGroups){
  const votes=new Set(rows.map(row=>witnessed.get(row)));
  const id=witnessed.get(rows[0]);
  const unresolved=rows.filter(row=>!witnessed.has(row));
  const known=rows.length-unresolved.length;
  // Only a previously subordinate, still unverified briefing may follow its
  // already verified lead. It supplies no vote and cannot bridge two episodes.
  const keepCompanion=retainUnverifiedCompanions&&id&&votes.size===2&&votes.has(undefined)&&
   known>=2&&known>unresolved.length&&unresolved.every(row=>canKeepCompanion(row,rows[0]));
  if(id&&(votes.size===1||keepCompanion)&&!originalGroups.has(id)){
   if(!eligible.has(id))eligible.set(id,[]);
   eligible.get(id).push([key,rows[0]]);
   if(keepCompanion)for(const row of unresolved)companionRows.add(row);
  }else if(rows.some(row=>witnessed.has(row)))heldLegacyGroups++;
 }
 const promoted=new Map();
 let mergedEpisodes=0;
 for(const [id,entries] of eligible){
  if(entries.length<2)continue;
  // The candidate-pool schema requires an existing briefing ID. Retain the
  // first verified lead's ID for display, independent of incident identity.
  const group=retainUnverifiedCompanions?entries[0][1].id:id;
  if(retainUnverifiedCompanions&&(!reserved.has(group)||
   originalGroups.has(group)&&!entries.some(([key])=>key===group)))continue;
  mergedEpisodes++;
  for(const [key] of entries)promoted.set(key,group);
 }
 let unverifiedCompanions=0;
 const stories=ranked.map(row=>{
  const id=witnessed.get(row)??null, group=promoted.get(legacyKey(row));
  const companion=group&&companionRows.has(row);
  if(companion)unverifiedCompanions++;
  return {...row,...(group?{issueGroup:group}:{}),...(companion?{coverageRelationship:'unverified-previous-alternate',priorIssueGroup:legacyKey(row)}:{}),
   episodeId:id,episodeStatus:id?'source-supported':'unresolved'};
 });
 return {stories,verifiedBriefings:witnessed.size,verifiedEpisodes:new Set(witnessed.values()).size,
  presentation:{heldLegacyGroups,mergedLegacyGroups:promoted.size,mergedEpisodes,...(retainUnverifiedCompanions?{unverifiedCompanions}:{})}};
}
