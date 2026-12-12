// Generalized, source-clause issue alignment. No event-family dictionaries,
// embedding threshold, or topic-only join. A named object, distinctive
// contextual object terms, typed source actions and compatible stated time
// are independent pieces of evidence. Never establish occurrence equivalence.
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const tokens=s=>norm(s).split(' ').filter(Boolean);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const contains=(s,t)=>(' '+norm(s)+' ').includes(' '+norm(t)+' ');
const distinct=(a,b)=>a.filter(t=>!b.includes(t));
function namedSpans(value,claim){
 const title=value.row.title;
 // Existing extracted names plus exact proper-name phrases from source title.
 // Exclude actor names and geography-only references.
 const names=new Set(value.historical.names||[]);
 for(const m of String(title).matchAll(/\p{Lu}[\p{L}\p{M}\p{N}-]*(?:\s+\p{Lu}[\p{L}\p{M}\p{N}-]*)+/gu))names.add(norm(m[0]));
 return [...names].map(norm).filter(name=>{
  const terms=tokens(name);
  return terms.length>=2&&terms.every(t=>claim.object.includes(t))&&
   !terms.every(t=>claim.actor.includes(t))&&contains(title,name)&&contains(claim.scope,name)&&
   !(value.historical.places||[]).includes(name);
 }).sort();
}
export function buildClauseAlignmentIndex(prepared,identityPolicy){
 const postings=new Map(),frequency=new Map(),frames=new Map();
 const add=(map,key,id)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(id);};
 for(const [id,value] of prepared){
  const own=[];
  for(const claim of value.headlinePropositions){
   if(claim.basis==='role-action'||!claim.actor.length||!claim.object.length||!claim.scope||!contains(value.row.title,claim.scope))continue;
   for(const name of namedSpans(value,claim)){
    const context=distinct(claim.object,[...tokens(name),...claim.actor]).sort();
    own.push({name,context,claim});
    add(postings,name,id);
    for(const term of context)add(frequency,term,id);
   }
  }
  frames.set(value,own);
 }
 return {postings,frequency,frames,size:prepared.size,policy:identityPolicy};
}
function rareTerms(frame,index){
 return frame.context.filter(t=>index.size>0&&(index.frequency.get(t)?.size||0)/index.size<=index.policy.maxObjectDocumentFraction);
}
export function clauseAlignmentDependencies(value,index){
 return (index.frames.get(value)||[]).map(f=>[f.name,rareTerms(f,index)]);
}
export function clauseAlignmentCandidates(value,index){
 const ids=new Set();
 for(const f of index.frames.get(value)||[])for(const id of index.postings.get(f.name)||[])ids.add(id);
 return ids;
}
export function compareClauseAlignment(left,right,index,occurrenceConflict){
 if(!index?.policy||occurrenceConflict)return null;
 const matches=[];
 for(const a of index.frames.get(left)||[])for(const b of index.frames.get(right)||[]){
  if(a.name!==b.name)continue;
  const x=a.claim,y=b.claim;
  // Explicit incompatible occurrence time remains separate. Different actors
  // need a common stated time, not merely the publication day.
  if(x.timeScope.length&&y.timeScope.length&&!same(x.timeScope,y.timeScope))continue;
  const sameActor=same(x.actor,y.actor);
  const commonTime=x.timeScope.length>0&&same(x.timeScope,y.timeScope);
  if(!sameActor&&!commonTime)continue;
  const common=rareTerms(a,index).filter(t=>rareTerms(b,index).includes(t));
  if(common.length<index.policy.minDistinctiveObjectTerms)continue;
  if(x.predicate===y.predicate&&x.action===y.action&&x.state===y.state&&sameActor)continue;
  matches.push({name:a.name,common,left:x,right:y,commonTime:commonTime?x.timeScope:[],sameActor});
 }
 const keys=new Map(matches.map(m=>[JSON.stringify([m.name,m.common,m.commonTime,m.sameActor?m.left.actor:[]]),m]));
 if(keys.size!==1)return null;
 const [key,witness]=[...keys.entries()][0];
 return {type:'same-story',basis:'source-clause named issue alignment',storyKey:'clause:'+key,evidence:[{...witness,limitation:'Source-local issue continuity; distinct occurrences and source positions remain separate.'}]};
}
