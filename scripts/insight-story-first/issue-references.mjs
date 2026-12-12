// Explicit issue references are independent of article and occurrence identity.
// A reference has an actual source clause, a named subject, an issue object,
// and an episode discriminator. Never authorize membership from topic alone.
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[’']s\b/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const contains=(s,t)=>(' '+s+' ').includes(' '+t+' ');
const wordPattern=/[\p{L}\p{N}][\p{L}\p{M}\p{N}-]*/gu;
const qualifier=/\b(delayed|overdue|amended|revised|disputed|withdrawn|suspended|pending|proposed)\s+((?:[A-Z]{1,8}[-/]\d{1,8}[A-Z]?|\d{1,8}[-/][A-Z]{1,8}))\b/giu;
const ordinals=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'];
const ordinalPattern=/\b(?:day\s+(\d{1,3})|(\d{1,3})(?:st|nd|rd|th)\s+day|(?:the\s+)?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+day)\b/giu;
const ordinalsIn=text=>[...new Set([...text.matchAll(ordinalPattern)].map(m=>m[1]||m[2]?Number(m[1]||m[2]):ordinals.indexOf(m[3].toLowerCase())+1).filter(n=>n>0))];
const proper=s=>/^\p{Lu}[\p{L}\p{M}-]+$/u.test(s);
const keyOf=(kind,parts)=>JSON.stringify([kind,...parts]);
export function prepareIssueReferences(row,historical,policy){
 if(!policy||!Number.isFinite(row.publishedAt))return [];
 const title=String(row.title||''),lead=String(row.summary||'').slice(0,policy.maxLeadCharacters);
 const headlineClauses=title.includes('?')?title.split(/[|;:]/u).map(s=>s.trim()).filter(s=>s&&!s.includes('?')&&!/^(?:how|why|what|when|where|who|will|can|could|would|should|is|are|does|do|did)\b/iu.test(s)):[title];
 const clauses=[...headlineClauses,...lead.split(/(?<=[.!?;])\s+/u).slice(0,policy.maxLeadSentences)];
 const ignored=new Set(policy.ignoredNames||[]);
 const eligible=t=>t.length>=policy.minNameLength&&!ignored.has(t)&&/^\p{L}[\p{L}\p{M}]*$/u.test(t);
 const names=[...new Set([...(historical.names||[]),...(historical.places||[])])].filter(n=>n.split(' ').some(eligible));
 // A literal proper name inside a sentence supplies candidate name custody,
 // even when the fixed entity dictionary does not know a local place.
 const literal=new Set(clauses.flatMap(c=>[...c.matchAll(wordPattern)].filter(m=>m.index>0&&proper(m[0])).map(m=>norm(m[0])).filter(eligible)));
 const namedWords=new Set([...literal,...names.flatMap(n=>n.split(' ')).filter(eligible)]);
 const refs=new Map();
 const add=(key,kind,clause,field,parts)=>{if(!refs.has(key))refs.set(key,{key,kind,clause,field,...parts});};
 for(const [i,clause] of clauses.entries()){
  if(!clause||/\?/u.test(clause))continue;
  const text=norm(clause),field=i<headlineClauses.length?'title':'lead';
  // A recurring document identifier alone is not an episode. The explicit
  // qualifier and issuer must both appear in the same source statement.
  for(const m of clause.matchAll(qualifier)){
   const reference=m[2].toUpperCase(),episode=m[1].toLowerCase();
   // Only genuine uppercase document/record codes, not dates or prose.
   if(!/\p{Lu}/u.test(m[2]))continue;
   for(const name of names.filter(n=>contains(text,n)&&contains(norm(title),n))){
    const key=keyOf('qualified-document',[name,reference,episode]);
    add(key,'qualified-document',clause,field,{name,reference,episode});
   }
  }
  const days=ordinalsIn(clause);
  if(days.length!==1)continue;
  const tokens=[...clause.matchAll(wordPattern)].map(m=>({raw:m[0],word:norm(m[0]),at:m.index}));
  // An explicit episode-day count is paired with a literal named subject
  // and adjacent substantive descriptor in the *same* source clause.
  // The report day is a disambiguator, not an inferred event/start date.
  for(let j=0;j+1<tokens.length;j++){
   const a=tokens[j],b=tokens[j+1];
   if(!proper(a.raw)||!namedWords.has(a.word)||!eligible(a.word)||!eligible(b.word)||ordinals.includes(b.word))continue;
   if(!contains(norm(title),a.word+' '+b.word))continue;
   const reference=a.word+' '+b.word,reportedDay=new Date(row.publishedAt).toISOString().slice(0,10);
   const key=keyOf('episode-day',[reference,days[0],reportedDay]);
   add(key,'episode-day',clause,field,{name:a.word,reference,episodeDay:days[0],reportedDay});
  }
 }
 return [...refs.values()];
}
export function buildIssueReferenceIndex(prepared,policy){
 const postings=new Map();
 for(const [id,value] of prepared)for(const ref of value.issueReferences){
  if(!postings.has(ref.key))postings.set(ref.key,new Set());
  postings.get(ref.key).add(id);
 }
 return {postings,size:prepared.size,fraction:policy.identity.maxObjectDocumentFraction};
}
const rare=(index,key)=>index.size>0&&index.postings.has(key)&&index.postings.get(key).size/index.size<=index.fraction;
export function issueReferenceDependencies(value,index){return value.issueReferences.map(r=>[r.key,rare(index,r.key)]);}
export function issueReferenceCandidates(value,index){
 const result=new Set();
 for(const ref of value.issueReferences)if(rare(index,ref.key))for(const id of index.postings.get(ref.key))result.add(id);
 return result;
}
export function compareIssueReferences(left,right,index,interval,conflict){
 if(!index||conflict||Math.abs(left.row.publishedAt-right.row.publishedAt)>interval)return null;
 const rightRefs=new Map(right.issueReferences.map(r=>[r.key,r]));
 const shared=left.issueReferences.filter(r=>rare(index,r.key)&&rightRefs.has(r.key));
 // Prefer an explicitly qualified document over a co-mentioned episode.
 // Multiple competing references remain unresolved, never a union.
 const documents=shared.filter(r=>r.kind==='qualified-document');
 const matches=documents.length?documents:shared;
 if(matches.length!==1)return null;
 const a=matches[0],b=rightRefs.get(a.key);
 if(a.field!=='title'&&b.field!=='title')return null;
 return {key:a.key,basis:'explicit named issue and episode discriminator',evidence:[{kind:a.kind,reference:a.reference,left:a.clause,right:b.clause,leftField:a.field,rightField:b.field,limitation:'Source-reported issue continuity; not identical occurrence, established fact, or independent corroboration.'}]};
}
