// General source-clause alignment, independent of event-family dictionaries.
// Match a source-local issue object plus independently witnessed participant
// or common stated time. Similarity and candidate retrieval are not admission.
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const tokens=s=>norm(s).split(' ').filter(Boolean);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const contains=(s,t)=>(' '+norm(s)+' ').includes(' '+norm(t)+' ');
const key=(kind,phrase)=>JSON.stringify([kind,phrase]);
const relative=/\b(?:today|yesterday|tomorrow|last|next|this|ago)\b/iu;
const day=r=>new Date(r.publishedAt).toISOString().slice(0,10);
function namedObjects(value,claim){
 const names=new Set(value.historical.names||[]);
 for(const m of String(value.row.title).matchAll(/\p{Lu}[\p{L}\p{M}\p{N}-]*(?:\s+\p{Lu}[\p{L}\p{M}\p{N}-]*)+/gu))names.add(norm(m[0]));
 return [...names].map(norm).filter(name=>{
  const ts=tokens(name);
  return ts.length>=2&&ts.every(t=>claim.object.includes(t))&&
   !ts.every(t=>claim.actor.includes(t))&&contains(claim.scope,name)&&
   !(value.historical.places||[]).includes(name);
 }).sort();
}
function actorWitness(value,claim){
 return (value.historical.names||[]).some(name=>tokens(name).every(t=>claim.actor.includes(t))&&contains(claim.scope,name));
}
function objectPhrases(claim,min){
 // Contiguous source text, not artificial concatenation of shared terms.
 const words=tokens(claim.scope),object=new Set(claim.object),actor=new Set(claim.actor),phrases=new Set();
 for(let i=0;i+min<=words.length;i++){
  const span=words.slice(i,i+min);
  if(new Set(span).size===min&&span.every(t=>object.has(t)&&!actor.has(t)))phrases.add(span.join(' '));
 }
 return [...phrases].sort();
}
export function buildClauseAlignmentIndex(prepared,policy){
 const postings=new Map(),frequency=new Map(),frames=new Map();
 const add=(map,k,id)=>{if(!map.has(k))map.set(k,new Set());map.get(k).add(id);};
 if(!policy)return {postings,frequency,frames,size:prepared.size,policy};
 for(const [id,value] of prepared){
  const own=[];
  for(const c of value.propositions)for(const term of c.object)add(frequency,term,id);
  for(const claim of value.headlinePropositions){
   if(claim.basis==='role-action'||!claim.actor.length||!claim.object.length||!claim.scope||!contains(value.row.title,claim.scope))continue;
   const participant=actorWitness(value,claim);
   const objects=[...namedObjects(value,claim).map(phrase=>({kind:'named',phrase})),...(participant?objectPhrases(claim,policy.minDistinctiveObjectTerms).map(phrase=>({kind:'phrase',phrase})):[])];
   for(const object of objects){
    const frame={...object,claim,participant};own.push(frame);add(postings,key(object.kind,object.phrase),id);
   }
  }
  frames.set(value,own);
 }
 return {postings,frequency,frames,size:prepared.size,policy};
}
function rare(t,index){
 return index.size>0&&(index.frequency.get(t)?.size||0)/index.size<=index.policy.maxObjectDocumentFraction;
}
function eligible(frame,index){
 const object=tokens(frame.phrase);
 return object.filter(t=>rare(t,index)).length>=index.policy.minDistinctiveObjectTerms;
}
export function clauseAlignmentDependencies(value,index){
 return (index.frames.get(value)||[]).map(f=>[f.kind,f.phrase,eligible(f,index),f.claim.object.filter(t=>rare(t,index))]);
}
export function clauseAlignmentCandidates(value,index){
 const ids=new Set();
 for(const f of index.frames.get(value)||[])if(eligible(f,index))for(const id of index.postings.get(key(f.kind,f.phrase))||[])ids.add(id);
 return ids;
}
export function compareClauseAlignment(left,right,index,occurrenceConflict){
 if(!index?.policy||occurrenceConflict)return null;
 const matches=[];
 for(const a of index.frames.get(left)||[])for(const b of index.frames.get(right)||[]){
  if(a.kind!==b.kind||a.phrase!==b.phrase||!eligible(a,index)||!eligible(b,index))continue;
  const x=a.claim,y=b.claim;
  const sameActor=same(x.actor,y.actor)&&a.participant&&b.participant;
  const relativeTime=[...x.timeScope,...y.timeScope].some(t=>relative.test(t));
  if(relativeTime&&day(left.row)!==day(right.row))continue;
  if(x.timeScope.length&&y.timeScope.length&&!same(x.timeScope,y.timeScope))continue;
  const commonTime=x.timeScope.length>0&&same(x.timeScope,y.timeScope)&&!relativeTime;
  if(!sameActor&&!(a.kind==='named'&&commonTime))continue;
  const shared=x.object.filter(t=>y.object.includes(t)&&rare(t,index)&&!x.actor.includes(t)&&!y.actor.includes(t));
  if(shared.length<index.policy.minDistinctiveObjectTerms)continue;
  if(x.predicate===y.predicate&&x.action===y.action&&x.state===y.state&&sameActor)continue;
  matches.push({kind:a.kind,phrase:a.phrase,shared,left:x,right:y,commonTime:commonTime?x.timeScope:[],sameActor});
 }
 // Multiple phrases from the same source-clause pair are one witness, but
 // competing clause scopes remain unresolved. Prefer explicit named objects.
 const byScope=new Map();
 for(const m of matches){
  const k=JSON.stringify([m.left.actor,m.left.object,m.right.actor,m.right.object,m.commonTime]);
  const prior=byScope.get(k);
  if(!prior||m.kind==='named'&&prior.kind!=='named'||m.kind===prior.kind&&(m.phrase.length>prior.phrase.length||m.phrase.length===prior.phrase.length&&m.phrase<prior.phrase))byScope.set(k,m);
 }
 if(byScope.size!==1)return null;
 const witness=[...byScope.values()][0];
 const scope=JSON.stringify([witness.kind,witness.phrase,witness.commonTime,witness.sameActor?witness.left.actor:[]]);
 // Do not manufacture a globally reusable identity from a context phrase.
 return {type:'same-story',basis:'source-clause issue object and participant alignment',storyKey:witness.kind==='named'?'clause:'+scope:null,evidence:[{...witness,limitation:'Source-local issue continuity; distinct occurrences and source positions remain separate.'}]};
}
