// An explicitly reported response can refer to an earlier event even when
// the grammatical speaker changes. No similarity score authorizes identity.
// Keep source clauses and the exact common named participants / phrase.
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[’']s\b/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const contains=(s,t)=>(' '+s+' ').includes(' '+t+' ');
const unique=a=>[...new Set(a)];
const response=/\b(?:in response to|in reaction to|react(?:s|ed|ing) to|following|after|respond(?:s|ed|ing) to|reject(?:s|ed|ing)|den(?:ies|ied|ying)|disput(?:es|ed|ing)|refut(?:es|ed|ing)|counter(?:s|ed|ing)|clarif(?:ies|ied|ying)|in retaliation for)\b/iu;
const pairKey=(a,b)=>JSON.stringify([a,b].sort());
export function prepareReportedContinuity(row,historical,policy){
 if(!policy)return [];
 const names=unique([...(historical.names||[]),...(historical.places||[])]).filter(n=>n.length>=policy.minNameLength);
 const summary=String(row.summary||'').slice(0,policy.maxLeadCharacters);
 const clauses=[row.title,...summary.split(/(?<=[.!?;])\s+/u).slice(0,policy.maxLeadSentences)];
 const results=[];
 for(const [i,clause] of clauses.entries()){
  const text=norm(clause),present=names.filter(n=>contains(text,n));
  const pairs=[];
  for(let a=0;a<present.length;a++)for(let b=a+1;b<present.length;b++){
   const x=present[a],y=present[b];
   // Two disjoint named references, not a nested organization name counted twice.
   if(x.split(' ').some(w=>y.split(' ').includes(w)))continue;
   pairs.push(pairKey(x,y));
  }
  if(!pairs.length)continue;
  const words=text.split(' '),phrases=unique(words.slice(1).map((w,j)=>words[j]+' '+w));
  results.push({field:i===0?'title':'lead',clause,pairs:unique(pairs),phrases,response:response.test(clause)});
 }
 return results;
}
export function buildReportedContinuityIndex(prepared,policy){
 const postings=new Map(),frequency=new Map(),stop=new Set(policy.stopWords||[]);
 const eligible=p=>p.split(' ').every(w=>w.length>=policy.minTokenLength&&!stop.has(w)&&!/^\d+$/u.test(w));
 const add=(map,k,id)=>{if(!map.has(k))map.set(k,new Set());map.get(k).add(id);};
 for(const [id,value] of prepared)for(const c of value.reportedContinuity){
  for(const pair of c.pairs)add(postings,pair,id);
  for(const p of c.phrases.filter(eligible))add(frequency,p,id);
 }
 return {postings,frequency,size:prepared.size,fraction:policy.identity.maxObjectDocumentFraction,eligible};
}
const rare=(map,key,index)=>index.size>0&&map.has(key)&&map.get(key).size/index.size<=index.fraction;
export function reportedContinuityDependencies(value,index){
 return value.reportedContinuity.map(c=>[c.pairs.filter(p=>rare(index.postings,p,index)).sort(),c.phrases.filter(p=>rare(index.frequency,p,index)).sort()]);
}
export function reportedContinuityCandidates(value,index){
 const result=new Set();
 for(const c of value.reportedContinuity)for(const p of c.pairs)if(rare(index.postings,p,index))for(const id of index.postings.get(p))result.add(id);
 return result;
}
export function compareReportedContinuity(left,right,index,interval,conflict){
 if(!index||conflict)return null;
 const dt=right.row.publishedAt-left.row.publishedAt;
 if(!Number.isFinite(dt)||Math.abs(dt)>interval)return null;
 for(const a of left.reportedContinuity)for(const b of right.reportedContinuity){
  // The later report must explicitly refer back/respond; at least one
  // original headline has to contain the same local event witness.
  if(!(dt>=0?b.response:a.response)||(a.field!=='title'&&b.field!=='title'))continue;
  const common=a.pairs.filter(k=>b.pairs.includes(k)&&rare(index.postings,k,index));
  if(common.length!==1)continue;
  const named=JSON.parse(common[0]),terms=new Set(named.flatMap(n=>n.split(' ')));
  const phrases=a.phrases.filter(p=>b.phrases.includes(p)&&rare(index.frequency,p,index)&&p.split(' ').every(w=>!terms.has(w)));
  if(!phrases.length)continue;
  return {basis:'explicitly reported response with common named participants and local development phrase',evidence:[{named,phrases,left:a.clause,right:b.clause,limitation:'Source-reported continuity; occurrence identity and factual agreement not established.'}]};
 }
 return null;
}
