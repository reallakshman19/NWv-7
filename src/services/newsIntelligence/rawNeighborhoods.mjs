// Independent source retrieval. Neighborhoods are candidate evidence, not verified memberships.
import {extractEventMentions,episodeConflict} from './eventMentions.mjs';
export function buildRawNeighborhoods({reports,activeUrls,policy,mentionPolicy,stopWords,frames=null}){
  if(!policy||!Array.isArray(stopWords))throw Error("Explicit retrieval policy required");
  const stop=new Set(stopWords),by=new Map(),docs=new Map(),df=new Map(),pf=new Map(),postings=new Map();
  const tokens=t=>(String(t||"").normalize("NFKC").toLowerCase().match(/[\p{L}][\p{L}'-]{2,}/gu)||[]).map(w=>w.replace(/'s$/,"").replace(/ies$/,"y").replace(/(?<=.{4})s$/,"")).filter(w=>!stop.has(w)&&w.length>=3);
  const phrases=t=>{const a=tokens(t),out=[];for(let i=0;i+1<a.length;i++)out.push(a[i]+" "+a[i+1]);return out;};
  const add=(map,k,u)=>{if(!map.has(k))map.set(k,new Set());map.get(k).add(u);};
  for(const r of reports){
    if(!r.url||by.has(r.url))throw Error("Canonical URLs required");
    by.set(r.url,r);
    const title=new Set(tokens(r.title)),terms=new Set([...title,...tokens(r.summary)]),titlePhrases=new Set(phrases(r.title)),allPhrases=new Set([...titlePhrases,...phrases(r.summary)]);
    const frame=frames?frames.get(r.url):extractEventMentions(r,mentionPolicy);
    if(!frame)throw Error('Missing prepared source mentions: '+r.url);
    docs.set(r.url,{title,terms,titlePhrases,allPhrases,frame});
    for(const t of terms)df.set(t,(df.get(t)||0)+1);
    for(const q of allPhrases){pf.set(q,(pf.get(q)||0)+1);if(!frame.multiEvent)add(postings,q,r.url);}
  }
  const rare=t=>(df.get(t)||0)/by.size<=policy.maxDocumentFraction;
  const rarePhrase=q=>(pf.get(q)||0)/by.size<=policy.maxPhraseFraction&&q.split(" ").every(rare);
  const idf=t=>Math.log(1+by.size/(1+(df.get(t)||0)));
  const weight=(d,t)=>idf(t)*(d.title.has(t)?policy.titleWeight:1);
  const norms=new Map([...docs].map(([u,d])=>[u,Math.sqrt([...d.terms].reduce((z,t)=>z+weight(d,t)**2,0))]));
  const scoped=new Map();for(const [u,d] of docs)if(d.frame.scopes.length===1&&!d.frame.multiEvent)add(scoped,d.frame.scopes[0].key,u);
  const receipts=[],candidates=[];let comparisons=0,excludedRoundups=0;
  for(const u of [...new Set(activeUrls)].sort()){
    const a=docs.get(u);if(!a)throw Error("Active source missing: "+u);
    const candidate={id:u,anchorUrl:u,memberUrls:[u]};
    if(a.frame.multiEvent){excludedRoundups++;candidates.push(candidate);continue;}
    const retrieved=new Set();
    for(const q of a.allPhrases)if(rarePhrase(q))for(const v of postings.get(q)||[])if(v!==u)retrieved.add(v);
    if(a.frame.scopes.length===1)for(const v of scoped.get(a.frame.scopes[0].key)||[])if(v!==u)retrieved.add(v);
    const eligible=[];
    for(const v of retrieved){
      comparisons++;const b=docs.get(v);
      if(episodeConflict(a.frame,b.frame))continue;
      const common=[...a.terms].filter(t=>b.terms.has(t)),context=common.filter(rare),shared=[...a.allPhrases].filter(q=>b.allPhrases.has(q)&&rarePhrase(q)&&(a.titlePhrases.has(q)||b.titlePhrases.has(q)));
      const similarity=common.reduce((z,t)=>z+weight(a,t)*weight(b,t),0)/(norms.get(u)*norms.get(v)||1);
      const scope=a.frame.scopes.length===1&&b.frame.scopes.length===1&&a.frame.scopes[0].key===b.frame.scopes[0].key&&(a.frame.scopes[0].field==='title'||b.frame.scopes[0].field==='title')&&Math.abs(by.get(u).publishedAt-by.get(v).publishedAt)<=mentionPolicy.instrumentMaxHours*3600000;
      if(!scope&&(context.length<policy.minimumSharedTerms||shared.length<policy.minimumSharedPhrases||similarity<policy.minimumSimilarity))continue;
      if(!scope&&(!context.some(t=>a.title.has(t))||!context.some(t=>b.title.has(t))))continue;
      eligible.push({url:v,similarity,scope:Boolean(scope),phrases:shared.sort(),context:context.sort()});
    }
    eligible.sort((a,b)=>Number(b.scope)-Number(a.scope)||b.similarity-a.similarity||a.url.localeCompare(b.url));
    const selected=eligible.slice(0,policy.maxNeighbors);
    candidate.memberUrls.push(...selected.map(x=>x.url));
    receipts.push({anchor:u,retrieved:retrieved.size,eligible:eligible.length,selected});
    candidates.push(candidate);
  }
  return {candidates,receipts,metrics:{active:candidates.length,retained:reports.length,comparisons,excludedRoundups,selected:receipts.reduce((z,r)=>z+r.selected.length,0)}};
}
