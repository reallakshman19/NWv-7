// Source-local event references complement exact proposition identity.
// Relationships are continuing-story witnesses, never occurrence proof.
const norm=value=>String(value||'').normalize('NFKC').replace(/[’']s\b/giu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const has=(text,value)=>(' '+text+' ').includes(' '+value+' ');
const compiledPolicies=new WeakMap();
function compilePolicy(p){let v=compiledPolicies.get(p);if(!v){v={skip:new Set(p.ignoredNames),families:new Map(p.families.map(f=>[f.id,new RegExp(f.pattern,'iu')])),site:new RegExp(p.siteDescriptorPattern,'iu'),legislation:new RegExp(p.legislationObjectPattern,'iu'),leadership:new RegExp(p.leadershipRolePattern,'iu'),national:new RegExp(p.legislationNationalPattern,'iu')};compiledPolicies.set(p,v);}return v;}
function aliasText(text,p){
 let value=norm(text);
 for(const [from,to] of Object.entries(p.jurisdictions))value=(' '+value+' ').replaceAll(' '+from+' ',' '+to+' ').trim();
 return value;
}
function sourceNames(text,p,skip){
 const normalized=aliasText(text,p),jurisdictions=p.jurisdictionNames.filter(v=>has(normalized,v)),geoTerms=new Set(jurisdictions.flatMap(v=>v.split(' ')));
 const names=[...new Set([...text.matchAll(/[\p{Lu}][\p{L}\p{M}-]+/gu)].flatMap(m=>norm(m[0]).split(' ')).filter(t=>t.length>=p.minNameLength&&!skip.has(t)&&!geoTerms.has(t)&&!p.jurisdictions[t]))].sort();
 return {normalized,jurisdictions,names};
}
function destinations(normalized,p){
 return p.jurisdictionNames.filter(place=>{
  const literal=norm(place);
  if(!literal||literal!==place)return false;
  return new RegExp('(?:^|\\s)'+literal+'\\s+(?:official\\s+)?'+p.visitDestinationPattern+'(?:\\s|$)|(?:^|\\s)'+p.visitDestinationPattern+'\\s+(?:to|in|at)\\s+'+literal+'(?:\\s|$)','iu').test(normalized);
 });
}
function namedSites(clause,normalized,names,p){
 if(!compilePolicy(p).site.test(normalized))return [];
 const out=[];
 for(const m of clause.matchAll(/([\p{Lu}][\p{L}\p{M}-]+)\s+([\p{Lu}][\p{L}\p{M}-]+)/gu)){
  const a=norm(m[1]),b=norm(m[2]);if(names.includes(a)&&names.includes(b)&&a!==b)out.push(a+' '+b);
 }
 return [...new Set(out)];
}
export function prepareEventReferences(row,p){
 if(!p)return [];
 const compiled=compilePolicy(p),skip=compiled.skip,title=String(row.title||''),summary=String(row.summary||row.excerpt||'').replace(/<[^>]*>/g,' '),headline=sourceNames(title,p,skip);
 const leads=[...new Set(summary.slice(0,p.maxLeadCharacters).split(/(?<=[.!?])\s+(?=[\p{Lu}“"'])/u))].slice(0,p.maxLeadSentences);
 const out=[];
 for(const [i,clause] of [title,...leads].entries()){
  const {normalized,jurisdictions,names}=sourceNames(clause,p,skip);
  if(!normalized)continue;
  for(const family of p.families){
   const match=compiled.families.get(family.id).exec(normalized);
   if(!match)continue;
   const marker=match[0],object=family.scope==='legislation'?compiled.legislation.exec(normalized)?.[0]||null:null;
   if(family.scope==='legislation'&&!object)continue;
   if(family.scope==='leadership'&&!compiled.leadership.test(normalized))continue;
   const before=normalized.slice(0,match.index).trim().split(' ');
   const instrument=family.scope==='instrument'?before.slice(-2).filter(t=>!skip.has(t)||t==='water'):null;
   const instrumentKey=instrument?.length&&instrument.some(t=>names.includes(t))?instrument.join(' ')+' '+marker:null;
   if(family.scope==='instrument'&&!instrumentKey)continue;
   // Bridge a participant from the lead only when both source clauses explicitly describe a visit.
   const visitBridge=i>0&&family.scope==='visit'&&compiled.families.get(family.id).test(headline.normalized);
   const geo=visitBridge&&jurisdictions.length===0?headline.jurisdictions:jurisdictions;
   const ownDestinations=family.scope==='visit'?destinations(normalized,p):[];
   const headlineDestinations=visitBridge?destinations(headline.normalized,p):[];
   const visitDestinations=ownDestinations.length?ownDestinations:headlineDestinations.length===1?headlineDestinations:[];
   const nationalLegislation=family.scope==='legislation'&&compiled.national.test(normalized);
   const sites=family.scope==='incident'?namedSites(clause,normalized,names,p):[];
   out.push({family:family.id,scope:family.scope,marker,object,instrumentKey,names,jurisdictions:geo,visitDestinations,nationalLegislation,sites,headlineNames:headline.names,clause,headline:visitBridge?title:null,field:i===0?'title':'lead'});
  }
 }
 return out;
}
function keys(r){
 if(r.scope==='instrument')return [r.family+':'+r.instrumentKey];
 if(r.scope==='jurisdiction')return r.jurisdictions.map(j=>r.family+':'+j);
 if(r.scope==='legislation')return [r.family+':'+r.object];
 return r.names.map(n=>r.family+':'+n);
}
export function buildEventReferenceIndex(prepared,p){
 const frequency=new Map(),postings=new Map();
 for(const [id,value] of prepared){
  for(const name of new Set(value.references.flatMap(r=>r.names)))frequency.set(name,(frequency.get(name)||0)+1);
  for(const r of value.references)for(const key of keys(r)){
   if(!postings.has(key))postings.set(key,new Set());
   postings.get(key).add(id);
  }
 }
 return {frequency,postings,size:prepared.size,policy:p};
}
export function referenceCandidates(value,index){
 const out=new Set();
 for(const r of value.references)for(const key of keys(r)){
  if(!['instrument','jurisdiction','legislation'].includes(r.scope)){
   const name=key.slice(r.family.length+1);
   if((index.frequency.get(name)||0)/index.size>index.policy.maxDocumentFraction)continue;
  }
  for(const id of index.postings.get(key)||[])out.add(id);
 }
 return out;
}
export function compareEventReferences(left,right,index){
 if(!index?.size||!index.policy)return null;
 const p=index.policy,hours=Math.abs(Number(left.row.publishedAt)-Number(right.row.publishedAt))/3600000,matches=[];
 for(const a of left.references)for(const b of right.references){
  if(a.family!==b.family)continue;
  const family=p.families.find(f=>f.id===a.family);
  if(!Number.isFinite(hours)||hours>family.maxHours)continue;
  const sharedNames=a.names.filter(n=>b.names.includes(n)&&(index.frequency.get(n)||0)/index.size<=p.maxDocumentFraction);
  const jurisdictions=a.jurisdictions.filter(n=>b.jurisdictions.includes(n));
  if(a.field!=='title'&&b.field!=='title'&&!(a.scope==='leadership'&&sharedNames.some(n=>a.headlineNames.includes(n)&&b.headlineNames.includes(n))))continue;
  let identity=[];
  if(a.scope==='instrument'&&a.instrumentKey===b.instrumentKey&&sharedNames.length>=family.minNames)identity=[a.instrumentKey];
  else if(a.scope==='jurisdiction'&&jurisdictions.length===1)identity=jurisdictions;
  else if(a.scope==='leadership'&&sharedNames.length>=family.minNames&&jurisdictions.length===1)identity=[...jurisdictions,...sharedNames];
  else if(a.scope==='visit'&&sharedNames.length>=family.minNames){
   const sharedDestinations=a.visitDestinations.filter(v=>b.visitDestinations.includes(v));
   if(sharedDestinations.length===1)identity=[...sharedDestinations,...sharedNames];
  }
  else if(a.scope==='incident'&&sharedNames.length>=family.minNames){
   const sameSite=a.sites.filter(v=>b.sites.includes(v)&&v.split(' ').every(n=>sharedNames.includes(n)));
   if(sameSite.length===1)identity=sameSite;
   else if(a.field==='title'&&b.field==='title'&&a.marker===b.marker&&jurisdictions.length===1)identity=[...jurisdictions,...sharedNames];
  }
  else if(a.scope==='legislation'&&a.object===b.object){
   // National measure with distinct regional responses: bare subject words
   // do not establish that the same legislative object is being discussed.
   const numbered=/\b\d+(?:st|nd|rd|th)?\b/u.test(a.object);
   if(numbered||jurisdictions.length===1||a.nationalLegislation&&b.nationalLegislation)identity=[a.object,...jurisdictions];
  }
  if(identity.length)matches.push({type:'same-story',basis:'typed source-local event reference',evidence:{family:a.family,identity,left:a,right:b},priority:Number(a.field==='title')+Number(b.field==='title')});
 }
 return matches.sort((a,b)=>b.priority-a.priority||b.evidence.identity.length-a.evidence.identity.length)[0]||null;
}

// Canonicalize only a complete bounded source clause naming an institutional
// actor, the precise procedure and its outcome. Extra details remain separate.
export function proceduralClaimIdentity(text,row,p){
 const original=String(text||''),normalized=aliasText(original,p);
 const title=aliasText(row?.title,p);
 if(!normalized||!has(title,normalized))return null;
 for(const rule of p.proceduralClaimRules||[]){
  for(const jurisdiction of p.jurisdictionNames){
   if(!has(normalized,jurisdiction))continue;
   const actions=Object.keys(rule.actions).join('|');
   const pattern=new RegExp('^'+jurisdiction+' ('+rule.actorPattern+') ('+actions+') '+rule.objectPattern+'$','iu');
   const match=pattern.exec(normalized);
   if(!match)continue;
   const published=Number(row?.publishedAt);
   if(!Number.isFinite(published)||published<=0)return null;
   return JSON.stringify([rule.family,jurisdiction,match[1],rule.actions[match[2]],new Date(published).toISOString().slice(0,10)]);
  }
 }
 return null;
}
