// A presentation group is not a union of story membership or occurrences.
// Require reciprocal direct source relationships and a shared majority in
// both original member sets. Complete-link groups prohibit transitive bridges.
const directTypes=new Set(['same-story','same-occurrence','same-report']);
// Market briefings with different reporting intervals can share an explicitly
// witnessed currency pair even when one peripheral ranked anchor is unresolved.
// Never infer the currency jurisdiction from the publisher or a bare name.
const currencies='rupee|dollar|pound|yen|euro|franc|yuan|ringgit|baht|peso|rand|dinar|rial|riyal';
function currencyWitnesses(story,detail){
 const subject=new RegExp('^(?:([A-Za-z]+)\\s+)?('+currencies+')\\b','iu').exec(story.title);
 const focus=subject?.[2]?.toLowerCase(),modifier=subject?.[1]?.toLowerCase();
 const witnesses=new Map();if(!focus)return witnesses;
 const quote=new RegExp('\\b([A-Za-z]+)\\s+('+currencies+')\\b(?:[^.!?]|\\.(?=\\d)){0,140}\\bagainst\\s+(?:the\\s+)?([A-Za-z]+)\\s+('+currencies+')\\b','giu');
 for(const day of detail?.days||[])for(const angle of day.angles||[])for(const c of angle.contributions||[])for(const st of c.sourceStatements||[]){
  if(!c.sources?.some(r=>r.url===st.url&&r.publishedAt===st.publishedAt))continue;
  for(const m of st.text.matchAll(quote)){
   if(m[2].toLowerCase()!==focus||modifier&&modifier!==m[1].toLowerCase())continue;
   // Reject modifier words that do not identify a named currency.
   if(!/^[A-Z]/u.test(m[1])||!/^[A-Z]/u.test(m[3]))continue;
   witnesses.set(JSON.stringify([st.url,st.publishedAt,st.text,m.slice(1).map(v=>v.toLowerCase())]),st.url);
  }
 }
 return witnesses;
}
export function groupIssueCandidates(candidates,audits,detailsById=new Map()){
 const byAnchor=new Map(audits.map(a=>[a.anchorUrl,new Set((a.edges||[]).filter(e=>e.leftUrl===a.anchorUrl&&directTypes.has(e.type)).map(e=>e.rightUrl))]));
 const prepared=candidates.map(s=>({story:s,members:new Set(s.memberUrls),anchors:s.rankAnchors.map(a=>a.url),currency:currencyWitnesses(s,detailsById.get(s.id))}));
 const related=(a,b)=>{
  if(!a.anchors.length||!b.anchors.length)return false;
  const direct=a.anchors.every(u=>b.anchors.every(v=>u===v||byAnchor.get(u)?.has(v)&&byAnchor.get(v)?.has(u)));
  const shared=[...a.members].filter(u=>b.members.has(u));
  if(shared.length<=1||2*shared.length<a.members.size||2*shared.length<b.members.size)return false;
  if(direct)return true;
  const reciprocal=a.anchors.some(u=>b.anchors.some(v=>u===v||byAnchor.get(u)?.has(v)&&byAnchor.get(v)?.has(u)));
  return reciprocal&&[...a.currency].some(([key,url])=>b.currency.has(key)&&shared.includes(url));
 };
 const groups=[];
 for(const row of prepared){
  const compatible=groups.find(g=>g.every(peer=>related(row,peer)));
  if(compatible)compatible.push(row);else groups.push([row]);
 }
 const ids=new Map();
 for(const group of groups){
  const id=group.map(r=>r.story.id).sort()[0];
  for(const r of group)ids.set(r.story.id,id);
 }
 return candidates.map(s=>({...s,issueGroup:ids.get(s.id)}));
}
export function selectDistinctIssues(ranked,limit){
 const groups=new Map(),companion=[];
 for(const story of ranked){
  if(story.coverageRelationship==='unverified-previous-alternate'){companion.push(story);continue;}
  const group=story.issueGroup||story.id;
  if(!groups.has(group))groups.set(group,[]);
  groups.get(group).push(story);
 }
 for(const story of companion){
  const lead=groups.get(story.issueGroup);
  if(lead)lead.push(story);else groups.set(story.id,[story]);
 }
 return [...groups.values()].slice(0,limit).map(([lead,...others])=>({
  ...lead,alternateBriefings:others.map(s=>({id:s.id,title:s.title,detail:s.detail,dayCount:s.dayCount,reportCount:s.reportCount,...(s.anchorUrl?{anchorUrl:s.anchorUrl}:{}),...(s.coverageRelationship?{coverageRelationship:s.coverageRelationship}:{}),...(s.imageUrl?{imageUrl:s.imageUrl}:{}),...(s.imageMedia!==undefined?{imageMedia:s.imageMedia}:{})}))
 }));
}
