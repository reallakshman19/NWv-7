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
 let verifiedBriefings=0;
 const verified=new Set();
 const stories=ranked.map(row=>{
  const anchors=[...new Set([row.anchorUrl,...(row.rankAnchors??[]).map(a=>a.url)].filter(Boolean))];
  const id=byUrl.get(anchors[0]);
  if(!anchors.length||!id||!anchors.every(u=>byUrl.get(u)===id))return {...row,episodeId:null,episodeStatus:'unresolved'};
  verified.add(id);verifiedBriefings++;
  return {...row,issueGroup:id,episodeId:id,episodeStatus:'source-supported'};
 });
 return {stories,verifiedBriefings,verifiedEpisodes:verified.size};
}
