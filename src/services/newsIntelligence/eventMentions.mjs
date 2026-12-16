// Source-local mention contracts; no named incidents, cities or consumer-specific rules.
export function extractEventMentions(report,policy){
  if(!policy||!Array.isArray(policy.nonPlaceWords))throw Error("Explicit mention policy required");
  const title=String(report.title||""),summary=String(report.summary||"").replace(/<[^>]+>/g," ");
  const norm=s=>s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const blocked=new Set(policy.nonPlaceWords.map(norm)),local=new RegExp(policy.localIncidentPattern,"iu"),roundup=new RegExp(policy.roundupPattern,"iu");
  const mentions=[];
  const put=(kind,value,field,span)=>{const key=norm(value);if(key&&!blocked.has(key)&&key.split(" ").length<=policy.maxPlaceWords&&!mentions.some(m=>m.kind===kind&&m.value===key))mentions.push({kind,value:key,field,span,url:report.url});};
  // Source-declared occurrence references are not inferred from article IDs.
  for(const [field,kind] of [["eventOccurrenceId","occurrence-id"],["incidentId","incident-id"],["eventDate","event-date"]])if(report[field])put(kind,String(report[field]),field,String(report[field]));
  // Only headline-local event sites, or a headline site corroborated by a lead.
  // Datelines on their own are never treated as event location.
  if(local.test(title)&&!roundup.test(title)){
    const terminal=title.match(/\b(?:in|at|near)\s+(\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*){0,3})(?:\s+(?:district|city|town|village))?\s*[.!?]?$/u);
    if(terminal)put("local-incident-site",terminal[1],"title",terminal[0]);
    const lead=summary.match(/\b(?:in|near|at)\s+(\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*){0,3})\s+(?:district|city|town|village)\b/u);
    if(lead&&(" "+norm(title)+" ").includes(" "+norm(lead[1])+" "))put("local-incident-site",lead[1],"title+lead",lead[0]);
    const dateline=summary.match(/^([A-Z][A-Z\s-]{2,40}):/);
    if(dateline&&lead&&norm(dateline[1])===norm(lead[1])&&(" "+norm(title)+" ").includes(" "+norm(dateline[1])+" "))put("local-incident-site",dateline[1],"title+lead",dateline[0]+" "+lead[0]);
  }
  return {url:report.url,multiEvent:roundup.test(title),mentions};
}
export function episodeConflict(left,right){
  // Event IDs and dates are occurrence-level, not automatic parent-episode vetoes.
  // A local crime at a different explicitly bound site is incompatible unless
  // the source describes both sites (then defer instead of inventing separation).
  const sites=x=>x.mentions.filter(m=>m.kind==="local-incident-site");
  const a=sites(left),b=sites(right);
  if(left.multiEvent||right.multiEvent||a.length!==1||b.length!==1||a[0].value===b[0].value)return null;
  return {kind:"distinct-local-incident-site",scope:"provisional-episode",left:a[0],right:b[0],limitation:"Explicit primary local incident locations differ; cross-location continuity remains subject to separate causal evidence."};
}
export function automaticCannotLinks({reports,candidates,policy}){
  const by=new Map(reports.map(r=>[r.url,extractEventMentions(r,policy)]));
  const result=[];
  for(let i=0;i<candidates.length;i++)for(let j=i+1;j<candidates.length;j++){
    const a=candidates[i],b=candidates[j],e=episodeConflict(by.get(a.anchorUrl),by.get(b.anchorUrl));
    if(e)result.push({leftId:a.id,rightId:b.id,evidence:e});
  }
  return {links:result,mentions:[...by.values()]};
}
