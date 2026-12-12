// A presentation group is not a union of story membership or occurrences.
// Require reciprocal direct source relationships and a shared majority in
// both original member sets. Complete-link groups prohibit transitive bridges.
const directTypes=new Set(['same-story','same-occurrence','same-report']);
export function groupIssueCandidates(candidates,audits){
 const byAnchor=new Map(audits.map(a=>[a.anchorUrl,new Set((a.edges||[]).filter(e=>e.leftUrl===a.anchorUrl&&directTypes.has(e.type)).map(e=>e.rightUrl))]));
 const prepared=candidates.map(s=>({story:s,members:new Set(s.memberUrls),anchors:s.rankAnchors.map(a=>a.url)}));
 const related=(a,b)=>{
  if(!a.anchors.length||!b.anchors.length)return false;
  const direct=a.anchors.every(u=>b.anchors.every(v=>u===v||byAnchor.get(u)?.has(v)&&byAnchor.get(v)?.has(u)));
  if(!direct)return false;
  const common=[...a.members].filter(u=>b.members.has(u)).length;
  return common>1&&2*common>=a.members.size&&2*common>=b.members.size;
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
 const groups=new Map();
 for(const story of ranked){
  const group=story.issueGroup||story.id;
  if(!groups.has(group))groups.set(group,[]);
  groups.get(group).push(story);
 }
 return [...groups.values()].slice(0,limit).map(([lead,...others])=>({
  ...lead,alternateBriefings:others.map(s=>({id:s.id,title:s.title,detail:s.detail,dayCount:s.dayCount,reportCount:s.reportCount}))
 }));
}
