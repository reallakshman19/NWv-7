// A browse-only index over already visible stories, not a grouping or ranking
// input. Never turn a path through a third story into a direct suggestion.
const MAX_STORIES=24,MAX_REPORTS=200,MIN_COMMON=3,MAX_PER_CARD=5;
const host=url=>{
 try{
  const u=new URL(url);
  return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?
   u.hostname.replace(/^www\./u,''):null;
 }catch{return null;}
};
function sources(story){
 const urls=new Set(Array.isArray(story.memberUrls)?
  story.memberUrls.filter(u=>typeof u==='string'&&host(u)).slice(0,MAX_REPORTS):[]);
 const anchors=new Set(Array.isArray(story.rankAnchors)?
  story.rankAnchors.map(a=>a?.url).filter(u=>urls.has(u)):[]);
 if(story.anchorUrl&&urls.has(story.anchorUrl))anchors.add(story.anchorUrl);
 return {urls,anchors};
}
export function relatedCoverageForEdition(stories){
 const result=new Map();
 if(!Array.isArray(stories)||stories.length>MAX_STORIES||
    stories.some(s=>typeof s?.id!=='string'||!s.id)||new Set(stories.map(s=>s.id)).size!==stories.length)return result;
 const scopes=stories.map(sources);
 stories.forEach((story,i)=>result.set(story.id,[]));
 for(let i=0;i<stories.length;i++)for(let j=i+1;j<stories.length;j++){
  const left=stories[i],right=stories[j],a=scopes[i],b=scopes[j];
  if((left.issueGroup&&left.issueGroup===right.issueGroup)||
     (left.episodeStatus==='source-supported'&&right.episodeStatus==='source-supported'&&
      left.episodeId&&right.episodeId))continue;
  if(!a.anchors.size||!b.anchors.size)continue;
  // Other angles on an already grouped issue are routed elsewhere.
  const alternates=s=>Array.isArray(s.alternateBriefings)?s.alternateBriefings:[];
  if(alternates(left).some(s=>s?.id===right.id)||alternates(right).some(s=>s?.id===left.id))continue;
  const shared=[...a.urls].filter(u=>b.urls.has(u)&&!a.anchors.has(u)&&!b.anchors.has(u));
  if(shared.length<MIN_COMMON||new Set(shared.map(host)).size<2)continue;
  const reciprocal=[...a.anchors].some(u=>b.urls.has(u))&&[...b.anchors].some(u=>a.urls.has(u));
  const bilateral=shared.length/a.urls.size>=.25&&shared.length/b.urls.size>=.25;
  if(!reciprocal&&!bilateral)continue;
  const match=(index)=>({storyId:stories[index].id,position:index+1,sharedReportCount:shared.length});
  result.get(left.id).push(match(j));result.get(right.id).push(match(i));
 }
 for(const [id,pairs] of result)
  result.set(id,pairs.sort((a,b)=>a.position-b.position).slice(0,MAX_PER_CARD));
 return result;
}
