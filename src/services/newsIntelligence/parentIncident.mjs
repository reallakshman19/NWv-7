// Conservative parent-incident binding. A response report can identify an
// incident, but does not make the response itself the same occurrence.
const facility='(?:coal\\s+mine|mine|colliery|factory|refinery|warehouse|tunnel|bridge|construction\\s+site)';
const trigger='(?:blast|explosion|collapse|fire|flood|accident)';
const name="[\\p{Lu}][\\p{L}'’-]*(?:[ -][\\p{Lu}][\\p{L}'’-]*){0,2}";
const vague=/\b(?:new|old|state|regional|local|national|central|north|south|east|west|deadly|massive|underground|coal|the)\b/iu;
const action=/\b(?:rescu\p{L}*|search operation|trapped|evacuat\p{L}*)\b/iu;
const accountability=/\b(?:union\p{L}*|investigat\p{L}*|inquir\p{L}*|strict action|demand\p{L}*|probe)\b/iu;
const historical=/\b(?:years? ago|anniversary|retrospective|recalls?|previous disaster|history of)\b/iu;
const clauseBreak=/[;!?]|\.(?=\s)|\b(?:after which|meanwhile|whereas|unlike|compared with|following a separate|another|a different)\b/iu;
const normal=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const family=s=>/blast|explosion/iu.test(s)?'explosion':normal(s);
const siteType=s=>/mine|colliery/iu.test(s)?'mine':normal(s);
function place(x,policy){
 const value=normal(x);return value&&!vague.test(value)&&!policy.nonPlaceWords.some(w=>normal(w)===value)?value:null;
}
export function parentIncidentMentions(report,policy){
 const spans=[['title',String(report.title||'')],...String(report.summary||'').replace(/<[^>]+>/g,' ').split(clauseBreak).slice(0,2).map(x=>['lead',x])];
 const result=[];
 // Direct local phrasing or an incident explicitly bound to its named facility.
 const direct=new RegExp('('+name+')\\s+('+facility+')\\s+('+trigger+')\\b','gu');
 const bound=new RegExp('\\b('+trigger+')\\s+(?:at|inside|in)\\s+(?:the\\s+)?('+name+')\\s+('+facility+')\\b','gu');
 const loose=new RegExp('\\b'+trigger+'\\b','iu');
 for(const [field,raw] of spans){
  if(historical.test(raw)||!loose.test(raw))continue;
  const span=raw.trim();
  for(const [re,rev] of [[direct,false],[bound,true]])for(const m of span.matchAll(re)){
   const [ignored,a,b,c]=m,site=place(rev?b:a,policy);
   if(!site)continue;
   const key=JSON.stringify([site,siteType(rev?c:b),family(rev?a:c)]);
   if(result.some(x=>x.key===key))continue;
   const role=accountability.test(span)?'accountability':action.test(span)?'response':'incident-report';
   result.push({key,site,siteType:siteType(rev?c:b),phenomenon:family(rev?a:c),role,field,span,url:report.url});
  }
 }
 // More than one incident scope is ambiguous and cannot bridge groups.
 return result;
}
export function sourceLocalParentIncidentLinks({reports,candidates,frames,baseLinks=[]}){
 const by=new Map(reports.map(r=>[r.url,r]));
 const pairs=new Set(baseLinks.map(l=>JSON.stringify([l.leftId,l.rightId].sort())));
 const links=[];
 const sorted=[...candidates].sort((a,b)=>a.id.localeCompare(b.id));
 for(const [i,a] of sorted.entries())for(const b of sorted.slice(i+1)){
  const x=frames.get(a.anchorUrl),y=frames.get(b.anchorUrl);
  if(x?.multiEvent||y?.multiEvent||x?.parentIncidents?.length!==1||y?.parentIncidents?.length!==1)continue;
  const [left]=x.parentIncidents,[right]=y.parentIncidents;
  const ar=by.get(a.anchorUrl),br=by.get(b.anchorUrl);
  if(left.key!==right.key||!ar?.sourceGroup||!br?.sourceGroup||ar.sourceGroup===br.sourceGroup)continue;
  const delta=Math.abs(ar.publishedAt-br.publishedAt);
  if(!Number.isFinite(delta)||delta>48*3600000)continue;
  const bs=new Set(b.memberUrls),corroborating=[...new Set(a.memberUrls.filter(u=>bs.has(u)&&frames.get(u)?.parentIncidents?.length===1&&frames.get(u).parentIncidents[0].key===left.key&&u!==a.anchorUrl&&u!==b.anchorUrl&&by.get(u)?.sourceGroup&&by.get(u).sourceGroup!==ar.sourceGroup&&by.get(u)?.sourceGroup!==br.sourceGroup))].sort();
  const direct=pairs.has(JSON.stringify([a.id,b.id]));
  if(!direct&&!corroborating.length)continue;
  links.push({leftId:a.id,rightId:b.id,evidence:{kind:'source-local-parent-incident',left,right,directGraphAgreement:direct,corroborating,limitation:'Parent identity only; preserves response, inquiry and impact as separate occurrences.'}});
 }
 return links;
}
export function verifiedEpisodeAnchors(episode,links){
 const pairs=new Set(links.map(e=>JSON.stringify([e.leftId,e.rightId].sort())));
 const ids=episode.candidateIds;
 // Deterministic maximal complete subgroups, not connected-component merges.
 const groups=[];
 for(let i=0;i<ids.length;i++){
  const group=groups.find(g=>g.every(j=>pairs.has(JSON.stringify([ids[j],ids[i]].sort()))));
  if(group)group.push(i);else groups.push([i]);
 }
 return groups.filter(g=>g.length>1).map(g=>g.map(i=>episode.anchorUrls[i]));
}
