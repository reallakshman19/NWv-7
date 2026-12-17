// Shared provisional episode resolution. No consumer ranking or presentation dependencies.
// Input: canonical source records and candidate evidence neighborhoods; output: non-destructive associations.
// Publisher groups are corroborating labels, not proof of independent reporting.
export function resolveEpisodes({reports,candidates,policy:p,cannotLinks=[],typedLinks=[],nonBridgingIds=[]}) {
  if(!p?.version||!Array.isArray(p.stopWords))throw Error("Explicit CNIE policy required");
  const numeric=["maxTermFraction","maxPhraseFraction","titleWeight","minimumShared","minimumContainment","minimumSimilarity","minimumContextTerms","alternativeSimilarity","standaloneSimilarity","standaloneContextTerms","weakSimilarity","weakPenalty","containmentWeight","reciprocalWeight","minimumGroupCoverage","minimumProfileSize","minimumProfilePublishers","minimumProfileLinks","minimumProfileOverlap","profileLinkWeight","profileOverlapWeight","profileEvidenceCap","profileMargin"];
  for(const key of numeric)if(!Number.isFinite(p[key])||p[key]<0)throw Error("Invalid policy: "+key);
  const stop=new Set(p.stopWords);
  const tokens=t=>(String(t||"").normalize("NFKC").toLowerCase().match(/[\p{L}][\p{L}'-]{2,}/gu)||[]).map(w=>w.replace(/'s$/,"").replace(/ies$/,"y").replace(/(?<=.{4})s$/,"")).filter(w=>!stop.has(w)&&w.length>=3);
  const by=new Map(),docs=new Map(),phrases=new Map(),df=new Map(),pdf=new Map();
  for(const r of reports){
    if(!r.url||by.has(r.url))throw Error("Expected unique canonical source URL");
    by.set(r.url,r);
    const terms=new Set(tokens(r.title+" "+(r.summary||""))),ps=new Set();
    for(const part of [r.title,r.summary]){const tt=tokens(part);for(let k=0;k+1<tt.length;k++)ps.add(tt[k]+" "+tt[k+1]);}
    docs.set(r.url,terms);phrases.set(r.url,ps);
    for(const t of terms)df.set(t,(df.get(t)||0)+1);
    for(const q of ps)pdf.set(q,(pdf.get(q)||0)+1);
  }
  if(!by.size)throw Error("Source ledger empty");
  const rows=[...candidates].sort((a,b)=>a.id.localeCompare(b.id)),n=rows.length;
  if(new Set(rows.map(x=>x.id)).size!==n)throw Error("Candidate IDs must be unique");
  for(const x of rows)if(!by.has(x.anchorUrl)||!Array.isArray(x.memberUrls)||x.memberUrls.some(u=>!by.has(u)))throw Error("Missing source custody: "+x.id);
  const idf=t=>Math.log(1+by.size/(1+(df.get(t)||0)));
  const rare=t=>(df.get(t)||0)/by.size<=p.maxTermFraction;
  const vec=rows.map(x=>{const r=by.get(x.anchorUrl),v=new Map();for(const t of tokens(r.title))v.set(t,p.titleWeight*idf(t));for(const t of tokens(r.summary))if(!v.has(t))v.set(t,idf(t));return v});
  const norms=vec.map(v=>Math.sqrt([...v.values()].reduce((z,x)=>z+x*x,0)));
  const sets=rows.map(x=>new Set(x.memberUrls));
  const key=(a,b)=>JSON.stringify([a,b].sort());
  const veto=new Map(cannotLinks.map(e=>{if(!e.evidence||!e.leftId||!e.rightId)throw Error("Cannot-link requires source evidence");return [key(e.leftId,e.rightId),e.evidence]}));
  const typed=new Map(typedLinks.map(e=>[key(e.leftId,e.rightId),e]));
  const nonBridging=new Set(nonBridgingIds);
  const edges=Array.from({length:n},()=>Array(n).fill(null));let positiveCount=0;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
    const shared=[...sets[i]].filter(u=>sets[j].has(u));
    const containment=shared.length/Math.max(1,Math.min(sets[i].size,sets[j].size));
    const reciprocal=Number(sets[i].has(rows[j].anchorUrl))+Number(sets[j].has(rows[i].anchorUrl));
    const common=[...vec[i].keys()].filter(t=>vec[j].has(t));
    const similarity=common.reduce((z,t)=>z+vec[i].get(t)*vec[j].get(t),0)/(norms[i]*norms[j]||1);
    const terms=common.filter(t=>rare(t)&&shared.filter(u=>docs.get(u)?.has(t)).length>=Math.min(p.minimumShared,shared.length));
    const positive=(shared.length>=p.minimumShared&&containment>=p.minimumContainment&&similarity>=p.minimumSimilarity&&terms.length>=p.minimumContextTerms)||(shared.length>0&&similarity>=p.alternativeSimilarity&&terms.length>=p.minimumContextTerms)||(similarity>=p.standaloneSimilarity&&common.filter(rare).length>=p.standaloneContextTerms);
    const weak=shared.length>=p.minimumShared&&containment>=p.minimumContainment&&similarity<p.weakSimilarity&&terms.length===0;
    const conflict=veto.get(key(rows[i].id,rows[j].id))||null;
    const scope=typed.get(key(rows[i].id,rows[j].id));
    const nonBridge=nonBridging.has(rows[i].id)||nonBridging.has(rows[j].id);
    const weight=conflict||nonBridge?0:scope?Math.max(scope.weight,positive?1+similarity+containment*p.containmentWeight+reciprocal*p.reciprocalWeight:0):positive?1+similarity+containment*p.containmentWeight+reciprocal*p.reciprocalWeight:weak?-p.weakPenalty:0;
    if(weight>0)positiveCount++;
    edges[i][j]=edges[j][i]={weight,similarity,containment,shared:shared.length,reciprocal,terms,conflict,scope:scope?.evidence||null};
  }
  const groups=rows.map((_,i)=>[i]),decisions=[];
  while(true){
    let best=null;
    for(let a=0;a<groups.length;a++)for(let b=a+1;b<groups.length;b++){
      let sum=0,blocked=false;const ca=new Set(),cb=new Set();
      for(const i of groups[a])for(const j of groups[b]){const e=edges[i][j];if(e.conflict||e.weight<0)blocked=true;sum+=e.weight;if(e.weight>0){ca.add(i);cb.add(j)}}
      if(blocked||!ca.size||ca.size<Math.ceil(groups[a].length*p.minimumGroupCoverage)||cb.size<Math.ceil(groups[b].length*p.minimumGroupCoverage))continue;
      const score=sum/Math.sqrt(groups[a].length*groups[b].length),ids=[...groups[a],...groups[b]].sort((x,y)=>x-y),tie=ids.map(i=>rows[i].id).join("\u0000");
      if(!best||score>best.score||score===best.score&&tie<best.tie)best={a,b,score,ids,tie};
    }
    if(!best)break;
    decisions.push({kind:"graph-merge",left:groups[best.a].map(i=>rows[i].id),right:groups[best.b].map(i=>rows[i].id),score:best.score});
    groups[best.a]=best.ids;groups.splice(best.b,1);
  }
  function profile(i,g){
    if(nonBridging.has(rows[i].id)||g.some(j=>edges[i][j].conflict||nonBridging.has(rows[j].id)))return null;
    const anchor=rows[i].anchorUrl,own=by.get(anchor).sourceGroup,us=new Set(g.flatMap(k=>rows[k].memberUrls)),witnesses=[];
    for(const q of phrases.get(anchor)){
      const [a,b]=q.split(" ");if((pdf.get(q)||0)/by.size>p.maxPhraseFraction||!rare(a)||!rare(b))continue;
      const urls=[...us].filter(u=>u!==anchor&&by.get(u).sourceGroup&&by.get(u).sourceGroup!==own&&phrases.get(u).has(q));
      const publishers=[...new Set(urls.map(u=>by.get(u).sourceGroup))].sort();
      if(publishers.length<p.minimumProfilePublishers)continue;
      const context=[...vec[i].keys()].filter(t=>t!==a&&t!==b&&rare(t)&&urls.filter(u=>docs.get(u).has(t)).length>=p.minimumProfilePublishers).sort();
      if(context.length)witnesses.push({phrase:q,publishers,context,urls:urls.sort()});
    }
    const links=g.filter(j=>edges[i][j].weight>0).length,overlap=[...sets[i]].filter(u=>us.has(u)).length;
    if(!witnesses.length||links<p.minimumProfileLinks||overlap<p.minimumProfileOverlap)return null;
    return {i,group:g[0],links,overlap,witnesses,score:Math.max(...witnesses.map(w=>w.publishers.length))+Math.min(links,p.profileEvidenceCap)*p.profileLinkWeight+Math.min(overlap,p.profileEvidenceCap)*p.profileOverlapWeight};
  }
  const attachments=[];
  for(const g of groups.filter(g=>g.length===1)){
    const i=g[0],choices=groups.filter(h=>h.length>=p.minimumProfileSize&&h[0]!==i).map(h=>profile(i,h)).filter(Boolean).sort((a,b)=>b.score-a.score||a.group-b.group);
    if(choices.length&&(!choices[1]||choices[0].score>=choices[1].score+p.profileMargin))attachments.push(choices[0]);
  }
  // Evaluate attachments against the same frozen cores and each other. Never let
  // a newly attached report become a witness for another attachment in this pass.
  const accepted=[];
  for(const a of attachments.sort((x,y)=>y.score-x.score||x.i-y.i)){
    if(accepted.some(b=>a.group===b.group&&edges[a.i][b.i].conflict))continue;
    accepted.push(a);
    decisions.push({kind:"profile-attach",candidate:rows[a.i].id,core:rows[a.group].id,score:a.score,links:a.links,overlap:a.overlap,witnesses:a.witnesses});
  }
  const resolved=groups.filter(g=>!(g.length===1&&accepted.some(x=>x.i===g[0]))).map(g=>[...g,...accepted.filter(x=>x.group===g[0]).map(x=>x.i)].sort((a,b)=>a-b));
  return {version:p.version,metrics:{reports:by.size,candidates:n,pairs:n*(n-1)/2,positiveCount,groups:resolved.length},episodes:resolved.map(g=>({candidateIds:g.map(i=>rows[i].id),anchorUrls:g.map(i=>rows[i].anchorUrl),sourceUrls:[...new Set(g.flatMap(i=>rows[i].memberUrls))].sort(),status:g.length>1?"provisional-associated":"unresolved-singleton"})),decisions};
}
