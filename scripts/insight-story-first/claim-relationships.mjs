// Source-derived proposition witnesses. Retrieval similarity is not membership.
const norm=value=>String(value||'').normalize('NFKC').toLowerCase().trim();
const keys=values=>[...new Set((values||[]).map(norm).filter(Boolean))].sort();
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
export function propositionIdentity(claim,canonicalKey){
 const actor=keys(claim?.actor),object=keys(claim?.object);
 if(!actor.length||!object.length||!claim?.predicate)return null;
 return {actor,object,basis:claim.basis,predicate:claim.predicate,action:canonicalKey?JSON.parse(canonicalKey)[3]:claim.action||null,state:claim.state||null,modality:claim.modality||null,polarity:canonicalKey?JSON.parse(canonicalKey)[5]:claim.polarity||null,quantities:keys(claim.quantities),timeScope:keys(claim.timeScope),scope:claim.scope};
}
export function buildObjectIndex(prepared){
 const postings=new Map(),frequency=new Map();
 for(const [id,value] of prepared){
  const objects=new Set();
  for(const claim of value.propositions){
   const key=JSON.stringify(claim.object);
   if(!postings.has(key))postings.set(key,new Set());
   postings.get(key).add(id);
   for(const token of claim.object)objects.add(token);
  }
  for(const token of objects)frequency.set(token,(frequency.get(token)||0)+1);
 }
 return {postings,frequency,size:prepared.size};
}
// Generic named object, not an event-family pattern. Require identical
// distinctive headline-local name, explicit matching time and typed action.
function namedObjectSpans(title,object,actors){
 const out=[];
 for(const match of String(title||'').matchAll(/\p{Lu}[\p{L}\p{M}\p{N}-]*(?:\s+\p{Lu}[\p{L}\p{M}\p{N}-]*)+/gu)){
  const terms=keys(match[0].split(/\s+/u));
  if(terms.length>=2&&terms.every(t=>object.includes(t)&&!actors.includes(t)))out.push({key:terms.join(' '),text:match[0]});
 }
 return out;
}
function namedProceedingWitness(left,right,a,b,distinctive){
 if(a.basis==='role-action'||b.basis==='role-action'||!a.timeScope.length||!same(a.timeScope,b.timeScope)||a.predicate!==b.predicate||a.action!==b.action)return null;
 const actors=[...a.actor,...b.actor],names=namedObjectSpans(left.row.title,a.object,actors),others=namedObjectSpans(right.row.title,b.object,actors);
 const match=names.find(n=>others.some(o=>o.key===n.key)&&n.key.split(' ').every(t=>distinctive.includes(t)));
 return match?{type:'same-story',basis:'dated headline-local named object',evidence:{object:a.object,explicitTime:a.timeScope,leftSpan:match.text,rightSpan:others.find(o=>o.key===match.key).text,left:a,right:b}}:null;
}
export function comparePropositions(left,right,index,policy){
 if(!index?.size)return null;
 for(const a of left.propositions)for(const b of right.propositions){
  if(!same(a.object,b.object))continue;
  const distinctive=a.object.filter(t=>(index.frequency.get(t)||0)/index.size<=policy.maxObjectDocumentFraction);
  if(distinctive.length<policy.minDistinctiveObjectTerms)continue;
  if(!same(a.actor,b.actor)){
   const named=namedProceedingWitness(left,right,a,b,distinctive);
   if(named)return named;
   continue;
  }
  // Different explicit dates may denote distinct recurring occurrences.
  if(a.timeScope.length&&b.timeScope.length&&!same(a.timeScope,b.timeScope))continue;
  // Cross-action continuity requires independent headline-local witnesses.
  if(a.predicate!==b.predicate||a.action!==b.action){
   if(!left.headlinePropositions.some(x=>same(x.actor,a.actor)&&same(x.object,a.object))||
      !right.headlinePropositions.some(x=>same(x.actor,b.actor)&&same(x.object,b.object)))continue;
  }
  // A newly stated date or surface wording is not itself an editorial change.
  const quantitiesChanged=a.quantities.length&&b.quantities.length&&same(a.timeScope,b.timeScope)&&!same(a.quantities,b.quantities);
  const typedChange=a.basis!=='role-action'&&b.basis!=='role-action'&&(a.state!==b.state||a.predicate!==b.predicate||a.action!==b.action);
  const differs=quantitiesChanged||a.polarity!==b.polarity||a.modality!==b.modality||typedChange;
  return {type:'same-story',basis:differs?'specific proposition development':'specific proposition continuity',evidence:{actor:a.actor,object:a.object,distinctive,left:a,right:b}};
 }
 return null;
}
