// Continuing story != same occurrence. Reuse existing source-local scopes
// and explicitly asserted transitions. No topic-only or transitive membership.
const unique=values=>[...new Set(values)];
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const transitionKey=c=>JSON.stringify([c.subject,c.predicate,c.object]);
// Exact adjacent source words are secondary discriminators, never identity
// by themselves. Keep clause boundaries; no fuzzy matching or global union.
function sourcePhrases(text){
 return unique(String(text||'').split(/[.!?;:\n]+/u).flatMap(clause=>{
  const words=normalize(clause).split(' ').filter(Boolean);
  return words.slice(1).map((word,i)=>words[i]+' '+word);
 }));
}
export function prepareThreadWitness(row,refs,scopes,claims){
 const text=[row.title,row.summary].filter(Boolean).join(' ');
 // A numbered progression must be asserted in the source, not estimated
 // from retrieval similarity. Normalize explicit ordinal forms only.
 const days=[...text.matchAll(/\b(?:day\s+(\d{1,2})|(\d{1,2})(?:st|nd|rd|th)\s+day|(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+day)\b/gi)].map(m=>Number(m[1]||m[2])||['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'].indexOf(m[3]?.toLowerCase())+1).filter(Boolean);
 const day=unique(days).length===1?days[0]:null;
 const stamp=Number(row.publishedAt),origin=day&&Number.isFinite(stamp)?Math.floor(stamp/86400000)-day+1:null;
 const transitions=claims.map(({source,...claim})=>claim);
 const headlinePhrases=refs.thread?.length?sourcePhrases(row.title):[];
 const phrases=refs.thread?.length?unique([...headlinePhrases,...sourcePhrases(row.summary)]):[];
 const clauses=refs.thread?.length?[row.title,...String(row.summary||'').split(/[.!?;\n]+/u)].filter(Boolean).map((text,i)=>({text,headline:i===0,terms:unique(normalize(text).split(' ').filter(Boolean))})):[];
 return {scopes:refs.thread||[],qualified:scopes,day,origin,transitions,headlinePhrases,phrases,clauses};
}
export function buildThreadIndex(prepared,policy,lexicalPolicy){
 const postings=new Map(),add=(k,id)=>{if(!postings.has(k))postings.set(k,new Set());postings.get(k).add(id);};
 for(const [id,value] of prepared){for(const key of value.thread.scopes)add('scope:'+key,id);for(const c of value.thread.transitions)add('state:'+transitionKey(c),id);}
 const stop=new Set([...(lexicalPolicy?.stopWords||[]),...(lexicalPolicy?.referenceIdentity?.ignoredNames||[])]),phraseFrequency=new Map(),termFrequency=new Map();
 const eligible=phrase=>phrase.split(' ').every(word=>word.length>=lexicalPolicy?.minTokenLength&&!stop.has(word)&&!/^\d+$/u.test(word));
 for(const value of prepared.values())for(const phrase of value.thread.phrases.filter(eligible))phraseFrequency.set(phrase,(phraseFrequency.get(phrase)||0)+1);
 const eligibleTerm=term=>term.length>=lexicalPolicy?.minTokenLength&&!stop.has(term)&&!/^\d+$/u.test(term);
 for(const value of prepared.values())for(const term of unique(value.thread.clauses.flatMap(c=>c.terms)).filter(eligibleTerm))termFrequency.set(term,(termFrequency.get(term)||0)+1);
 return {postings,size:prepared.size,fraction:policy?.maxObjectDocumentFraction,phraseFrequency,eligible,termFrequency,eligibleTerm,minTerms:policy?.minDistinctiveObjectTerms};
}
const keys=v=>unique([...v.thread.scopes.map(k=>'scope:'+k),...v.thread.transitions.map(c=>'state:'+transitionKey(c))]);
const rare=(k,index)=>index?.size>0&&Number.isFinite(index.fraction)&&(index.postings.get(k)?.size||0)/index.size<=index.fraction;
const rarePhrase=(p,index)=>index?.eligible(p)&&index.phraseFrequency.has(p)&&index.phraseFrequency.get(p)/index.size<=index.fraction;
const rareTerm=(t,index)=>index?.eligibleTerm(t)&&index.termFrequency.has(t)&&index.termFrequency.get(t)/index.size<=index.fraction;
export function threadDependencies(value,index){return [keys(value).sort().map(k=>[k,rare(k,index)]),value.thread.phrases.filter(p=>rarePhrase(p,index)).sort(),unique(value.thread.clauses.flatMap(c=>c.terms)).filter(t=>rareTerm(t,index)).sort()];}
export function threadCandidates(value,index){const result=new Set();for(const k of keys(value))if(rare(k,index))for(const id of index.postings.get(k)||[])result.add(id);return result;}
export function threadEvidence(left,right,index,interval,conflict){
 const a=left.thread,b=right.thread;if(!a||!b)return null;
 const age=Math.abs(left.row.publishedAt-right.row.publishedAt);
 // Explicit progression is a shared episode discriminator even when an
 // existing occurrence ID differs. Do not promote an unnumbered search.
 const common=a.scopes.filter(k=>b.scopes.includes(k)&&rare('scope:'+k,index));
 if(common.length===1&&a.origin!==null&&a.origin===b.origin)
  return {basis:'shared source scope and explicit progression clock',evidence:[{scope:common[0],leftDay:a.day,rightDay:b.day,derivedOrigin:a.origin}]};
 if(conflict||age>interval)return null;
 // An explicitly shared scoped subject plus a rare matching source phrase
 // outside that subject can establish local development, not occurrence.
 // At least one source headline must contain the actual phrase. A shared
 // day counter with different inferred starts cannot use this fallback.
 if(common.length===1&&!(a.origin!==null&&b.origin!==null&&a.origin!==b.origin)){
  const scopeWords=new Set(normalize(common[0].split(':').slice(1).join(':')).split(' '));
  const shared=a.phrases.filter(p=>b.phrases.includes(p)&&rarePhrase(p,index)&&p.split(' ').every(w=>!scopeWords.has(w))&&(a.headlinePhrases.includes(p)||b.headlinePhrases.includes(p)));
  if(shared.length)return {basis:'shared source-local scope and explicit common development phrase',evidence:[{scope:common[0],phrases:shared,leftDay:a.day,rightDay:b.day}]};
  // A named scope alone is not identity. Two distinctive terms must occur
  // together in an original clause on each side, with a headline witness.
  // This permits reordered descriptions without accepting topic similarity.
  if(Number.isInteger(index.minTerms)&&index.minTerms>=2)for(const x of a.clauses)for(const y of b.clauses){
   if(!x.headline&&!y.headline)continue;
   const terms=x.terms.filter(term=>!scopeWords.has(term)&&y.terms.includes(term)&&rareTerm(term,index));
   if(terms.length>=index.minTerms)return {basis:'shared source scope and distinctive clause development',evidence:[{scope:common[0],terms,leftClause:x.text,rightClause:y.text,limitation:'Direct story development evidence, not identical occurrence or independent fact.'}]};
  }
 }
 // Known typed prospective/completed transitions need the exact named
 // subject and object, chronological publication and compatible states.
 for(const x of a.transitions)for(const y of b.transitions){
  if(transitionKey(x)!==transitionKey(y)||!rare('state:'+transitionKey(x),index))continue;
  const [before,after]=left.row.publishedAt<right.row.publishedAt?[x,y]:[y,x];
  if(left.row.publishedAt===right.row.publishedAt)continue;
  const changed=before.state==='awaited'&&after.state==='filed'||['unannounced','planned'].includes(before.state)&&after.state.startsWith('declared-');
  if(changed)return {basis:'source-attributed chronological state transition',evidence:[{before,after,subject:before.subject,object:before.object,limitation:'Reported state change; independent confirmation not established.'}]};
 }
 return null;
}
