import {createHash} from 'node:crypto';
import {extractLocalEntities} from '../../src/adapters/nlpAdapter.js';
import {createRetriever} from './retrieval.mjs';
import {bestRanked,digest,incrementalCache} from './incremental-cache.mjs';
import {semanticScoreCache} from './semantic-score-cache.mjs';

const canonical=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function entityKeys(text) {
  const values=extractLocalEntities(text);
  return [...new Set(Object.entries(values).flatMap(([kind,items])=>items.map(item=>kind+':'+canonical(item))))].sort();
}
export function buildEntityIndex(records,previous,version) {
  const cache=new Map((previous?.documents||[]).map(row=>[row.url,row]));
  let reused=0,computed=0;
  const documents=records.map(record=>{
    const source=record.versions.at(-1);
    const old=cache.get(record.url);
    const keys=previous?.version===version&&old?.content===source.content?old.keys:null;
    if(keys)reused++;else computed++;
    return {url:record.url,content:source.content,keys:keys||entityKeys(source.title+' '+source.summary)};
  });
  return {version,documents,metrics:{reused,computed}};
}
export function createEntityRetriever(index) {
  const postings=new Map();
  for(const doc of index.documents)for(const key of doc.keys){
    if(!postings.has(key))postings.set(key,[]);
    postings.get(key).push(doc.url);
  }
  return (keys,exclude)=>{
    const scores=new Map();
    for(const key of new Set(keys)){
      const matches=postings.get(key)||[];
      const weight=Math.log1p(index.documents.length/Math.max(matches.length,1));
      for(const url of matches)if(url!==exclude)scores.set(url,(scores.get(url)||0)+weight);
    }
    return [...scores].map(([url,score])=>({url,score})).sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url));
  };
}
export function createSemanticRetriever(semantic,records,ledgerIndex,scoreCache,{allowPartial=false}={}) {
  if(!semantic||semantic.ledgerIndex!==ledgerIndex)return null;
  const expected=new Map(records.map(r=>[r.url,createHash('sha256').update(r.versions.at(-1).content).digest('hex')]));
  const dimension=semantic.model.dimension,decoded=new Map(),unique=new Map();
  for(const [url,content] of Object.entries(semantic.documents)){
    if(expected.get(url)!==content)continue;
    let entry=unique.get(content);
    if(!entry){
      const raw=Buffer.from(semantic.vectors[content]||'','base64');
      if(raw.length!==dimension*4)continue;
      const vector=Float32Array.from({length:dimension},(_,i)=>raw.readFloatLE(i*4));
      if(!vector.every(Number.isFinite))continue;
      entry={key:createHash('sha256').update(content).update(raw).digest('hex'),vector};
      unique.set(content,entry);
    }
    decoded.set(url,entry);
  }
  if(!decoded.size||(!allowPartial&&decoded.size!==expected.size))return null;
  const corpusKeys=[...unique.values()].map(e=>e.key);
  const query=url=>{
    const anchor=decoded.get(url);
    if(!anchor)return [];
    const scores=[],byContent=new Map();
    const scoreFor=entry=>{
      let score=0;for(let i=0;i<dimension;i++)score+=anchor.vector[i]*entry.vector[i];return score;
    };
    const cached=scoreCache?.forAnchor(anchor.key,corpusKeys);
    for(const [other,entry] of decoded){
      if(other===url)continue;
      let score=byContent.get(entry.key);
      if(score===undefined){score=cached?cached.get(entry.key,()=>scoreFor(entry)):scoreFor(entry);byContent.set(entry.key,score);}
      scores.push({url:other,score});
    }
    cached?.finish();
    return scores.sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url));
  };
  query.hasAnchor=url=>decoded.has(url);
  query.coverage={indexed:decoded.size,expected:expected.size,missing:expected.size-decoded.size};
  return query;
}
// Each channel contributes candidates independently. No hard per-day evidence quota.
// The shortlist is retrieval only, never a proof of a story relationship.
export function createHybridRetriever(lexical,entities,semantic,records,policy,ledgerIndex,scoreCache,{allowPartialSemantic=false,focusUrls=null,focusLimit=null}={}) {
  const lexicalQuery=createRetriever(lexical,policy);
  const entityQuery=createEntityRetriever(entities);
  const semanticQuery=createSemanticRetriever(semantic,records,ledgerIndex,scoreCache,{allowPartial:allowPartialSemantic});
  const byUrl=new Map(records.map(r=>[r.url,r.versions.at(-1)]));
  const byEntity=new Map(entities.documents.map(d=>[d.url,d.keys]));
  const p=policy.retrieval;
  const focus=focusUrls===null?null:new Set(focusUrls);
  if(focus&&(!Number.isInteger(focusLimit)||focusLimit<1))throw Error('Explicit focused channel limit required');
  return (url,{limit=p.initialCandidateCount}={})=>{
    const source=byUrl.get(url);
    const semanticAvailable=allowPartialSemantic?Boolean(semanticQuery?.hasAnchor(url)):Boolean(semanticQuery);
    const semanticStatus=allowPartialSemantic?{semanticCoverage:semanticQuery?.coverage||{indexed:0,expected:records.length,missing:records.length}}:{};
    if(!source)return {rows:[],semanticAvailable,...semanticStatus};
    const groups=[
      ['lexical',p.lexicalWeight,lexicalQuery(source.title+' '+source.summary,{excludeUrl:url})],
      ['entity',p.entityWeight,entityQuery(byEntity.get(url)||[],url)],
      ['semantic',p.semanticWeight,semanticQuery?semanticQuery(url):[]],
    ];
    const fused=new Map(),focused=new Map();
    for(const [channel,weight,rows] of groups){
      let focusedCount=0;
      for(let i=0;i<rows.length;i++){
        const row=rows[i],prior=fused.get(row.url)||{url:row.url,score:0,channels:{}};
        prior.score+=weight/(p.fusionConstant+i+1);
        prior.channels[channel]={rank:i+1,score:row.score};
        fused.set(row.url,prior);
        // A global archive can crowd out active peers. Preserve independent
        // active shortlists from each channel; never use retrieval as identity.
        if(focus?.has(row.url)&&focusedCount<focusLimit){
          focusedCount++;const channels=focused.get(row.url)||[];channels.push(channel);focused.set(row.url,channels);
        }
      }
    }
    const total=fused.size;
    const rows=bestRanked([...fused.values()],limit,(a,b)=>b.score-a.score||a.url.localeCompare(b.url));
    // Explicit null retrieves full combined candidate population for recall audits.
    const focusedRows=focus?[...focused].map(([url,focusChannels])=>({...fused.get(url),focusChannels})).sort((a,b)=>b.score-a.score||a.url.localeCompare(b.url)):null;
    return {rows,total,semanticAvailable,...semanticStatus,...(focus?{focusedRows}: {})};
  };
}

// Identical corpus and policy only: corpus changes may alter fusion ranks.
export function createCachedHybridRetriever(lexical,entities,semantic,records,policy,ledgerIndex,previous,previousScores,options={}){
 const baseVersion=[options.allowPartialSemantic?'hybrid-partial-source-exact-v1':'hybrid-exact-v1',ledgerIndex,digest(lexical),digest(semantic),digest(entities.documents),policy];
 const version=digest(options.focusUrls==null?baseVersion:[...baseVersion,'active-channel-union-v1',[...new Set(options.focusUrls)].sort(),options.focusLimit]);
 const cache=incrementalCache(previous,version);
 const scores=policy.retrieval.persistSemanticScores===false?null:semanticScoreCache(previousScores,digest(['semantic-score-v1',semantic?.model||null]));
 let retrieve;
 return {query(url){return cache.get(url,()=>{
  retrieve??=createHybridRetriever(lexical,entities,semantic,records,policy,ledgerIndex,scores,options);
  return retrieve(url);
 });},metrics:cache.metrics,scoreMetrics:scores?.metrics||null,scoreSnapshot:()=>scores?.snapshot()||null,snapshot:()=>cache.snapshot()};
}
