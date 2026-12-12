export function tokenize(text,policy) {
  const stop=new Set(policy.stopWords);
  return (String(text||"").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(t=>t.length>=policy.minTokenLength&&!stop.has(t));
}

export function buildIndex(records,previous,policy) {
  const cache=new Map((previous?.documents||[]).map(d=>[d.url,d])),documents=[];
  let reused=0,computed=0;
  const policyKey=JSON.stringify([policy.titleWeight,policy.minTokenLength,policy.stopWords]);
  for(const r of records){
    const v=r.versions.at(-1),old=cache.get(r.url);
    let terms,len;
    if(previous?.policyKey===policyKey&&old?.content===v.content){({terms,len}=old);reused++;}
    else{
      const counts=new Map();
      for(const token of tokenize(v.title,policy))counts.set(token,(counts.get(token)||0)+policy.titleWeight);
      for(const token of tokenize(v.summary,policy))counts.set(token,(counts.get(token)||0)+1);
      terms=[...counts].sort(([a],[b])=>a.localeCompare(b));len=terms.reduce((n,[,count])=>n+count,0);computed++;
    }
    documents.push({url:r.url,content:v.content,publishedAt:v.publishedAt,terms,len});
  }
  return {policyKey,documents,metrics:{reused,computed}};
}

export function createRetriever(index,policy) {
  const postings=new Map();let total=0;
  for(const d of index.documents){
    total+=d.len;
    for(const [term,count] of d.terms){
      if(!postings.has(term))postings.set(term,[]);
      postings.get(term).push({url:d.url,count,len:d.len,publishedAt:d.publishedAt});
    }
  }
  const N=index.documents.length,avg=total/Math.max(N,1)||1;
  return function query(text,{limit,excludeUrl,from,to}={}){
    const scores=new Map();
    for(const term of new Set(tokenize(text,policy))){
      const list=postings.get(term)||[],idf=Math.log(1+(N-list.length+.5)/(list.length+.5));
      for(const d of list){
        if(d.url===excludeUrl||(from!==undefined&&d.publishedAt<from)||(to!==undefined&&d.publishedAt>to))continue;
        const weight=idf*d.count*(policy.k1+1)/(d.count+policy.k1*(1-policy.b+policy.b*d.len/avg));
        scores.set(d.url,(scores.get(d.url)||0)+weight);
      }
    }
    const ranked=[...scores].map(([url,score])=>({url,score})).sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url));
    return limit===undefined?ranked:ranked.slice(0,limit);
  };
}
