import {parentIncidentMentions} from './parentIncident.mjs';
import {articleParentMentions,bindArticleParentMentions} from './articleWitnesses.mjs';
// Source-local mention contracts; no named incidents, cities or consumer-specific rules.
export function extractEventMentions(report,policy,articleWitness=null){
  if(!policy||!Array.isArray(policy.nonPlaceWords))throw Error("Explicit mention policy required");
  const title=String(report.title||""),summary=String(report.summary||"").replace(/<[^>]+>/g," ");
  const norm=s=>s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const blocked=new Set(policy.nonPlaceWords.map(norm)),local=new RegExp(policy.localIncidentPattern,"iu"),roundup=new RegExp(policy.roundupPattern,"iu");
  const retrospective=new RegExp(policy.retrospectivePattern,'iu').test(title);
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
  const multiEvent=roundup.test(title)||retrospective;
  return {url:report.url,multiEvent,mentions,parentIncidents:multiEvent?[]:bindArticleParentMentions(parentIncidentMentions(report,policy),articleParentMentions(report.url,articleWitness,policy)),scopes:multiEvent?[]:instrumentScopes(report,policy)};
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
export function automaticCannotLinks({reports,candidates,policy,frames=null}){
  const by=frames||new Map(reports.map(r=>[r.url,extractEventMentions(r,policy)]));
  const result=[];
  for(let i=0;i<candidates.length;i++)for(let j=i+1;j<candidates.length;j++){
    const a=candidates[i],b=candidates[j],e=episodeConflict(by.get(a.anchorUrl),by.get(b.anchorUrl));
    if(e)result.push({leftId:a.id,rightId:b.id,evidence:e});
  }
  return {links:result,mentions:[...by.values()]};
}

export function instrumentScopes(report,policy){
 const norm=s=>String(s||"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim(),scopes=[],seen=new Set();
 for(const [field,text] of [["title",report.title],...String(report.summary||"").split(/(?<=[.!?])\s+/u).slice(0,2).map(x=>["lead",x])]){
  let normalized=" "+norm(text)+" ";for(const [a,b] of Object.entries(policy.jurisdictionAliases).sort((a,b)=>b[0].length-a[0].length))normalized=normalized.replaceAll(" "+a+" "," "+b+" ");
  const names=[...new Set(policy.jurisdictions.filter(n=>normalized.includes(" "+n+" ")).map(n=>policy.jurisdictionAliases[n]||n))].sort();if(names.length!==2)continue;
  for(const f of policy.instrumentFamilies){if(!new RegExp(f.pattern,"iu").test(normalized))continue;const key=JSON.stringify([f.id,names]);if(!seen.has(key)){seen.add(key);scopes.push({kind:"named-bilateral-process",key,family:f.id,parties:names,field,span:String(text),url:report.url});}}
 }return scopes;
}
export function typedScopeLinks({reports,candidates,policy,frames=null}){
 const by=new Map(reports.map(r=>[r.url,r])),prepared=frames||new Map(reports.map(r=>[r.url,extractEventMentions(r,policy)])),links=[];
 for(let i=0;i<candidates.length;i++)for(let j=i+1;j<candidates.length;j++){
  const a=candidates[i],b=candidates[j],x=prepared.get(a.anchorUrl),y=prepared.get(b.anchorUrl);
  if(x.multiEvent||y.multiEvent||Math.abs(by.get(a.anchorUrl).publishedAt-by.get(b.anchorUrl).publishedAt)>policy.instrumentMaxHours*3600000)continue;
  if(x.scopes.length!==1||y.scopes.length!==1||x.scopes[0].key!==y.scopes[0].key||x.scopes[0].field!=="title"&&y.scopes[0].field!=="title")continue;
  links.push({leftId:a.id,rightId:b.id,weight:policy.typedLinkWeight,evidence:{kind:"source-local-bilateral-process",left:x.scopes[0],right:y.scopes[0],limitation:"Continuing process identity, not individual occurrence or confirmed agreement."}});
 }return links;
}
