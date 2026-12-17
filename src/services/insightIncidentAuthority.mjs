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
export function applyIncidentAuthority(ranked, registry) {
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
 const originalGroups=new Map(), witnessed=new Map();
 for(const row of ranked){
  const group=legacyKey(row);
  if(!originalGroups.has(group))originalGroups.set(group,[]);
  originalGroups.get(group).push(row);
  const anchors=[...new Set([row.anchorUrl,...(row.rankAnchors??[]).map(a=>a.url)].filter(Boolean))];
  const id=byUrl.get(anchors[0]);
  if(id&&anchors.every(u=>byUrl.get(u)===id))witnessed.set(row,id);
 }
 // Apply authority to whole existing groups, never move individual rows out.
 // A partial vote is not proof about the unverified reports, and a split vote
 // must not make an existing card a bridge between distinct episodes.
 const eligible=new Map();
 let heldLegacyGroups=0;
 for(const [key,rows] of originalGroups){
  const votes=new Set(rows.map(row=>witnessed.get(row)));
  const id=votes.values().next().value;
  if(votes.size===1&&id&&!originalGroups.has(id)){
   if(!eligible.has(id))eligible.set(id,[]);
   eligible.get(id).push(key);
  }else if(rows.some(row=>witnessed.has(row)))heldLegacyGroups++;
 }
 const promoted=new Map();
 let mergedEpisodes=0;
 for(const [id,keys] of eligible){
  if(keys.length<2)continue;
  mergedEpisodes++;
  for(const key of keys)promoted.set(key,id);
 }
 const stories=ranked.map(row=>{
  const id=witnessed.get(row)??null, group=promoted.get(legacyKey(row));
  return {...row,...(group?{issueGroup:group}:{}),episodeId:id,episodeStatus:id?'source-supported':'unresolved'};
 });
 return {stories,verifiedBriefings:witnessed.size,verifiedEpisodes:new Set(witnessed.values()).size,
  presentation:{heldLegacyGroups,mergedLegacyGroups:promoted.size,mergedEpisodes}};
}
