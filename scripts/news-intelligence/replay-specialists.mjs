// Run with dependencies installed: node scripts/news-intelligence/replay-specialists.mjs
// Read-only, pinned actual archive; no publication or branch writes.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createServer} from 'vite';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {buildRawNeighborhoods} from '../../src/services/newsIntelligence/rawNeighborhoods.mjs';
import {resolveNewsEpisodes} from '../../src/services/newsIntelligence/resolveNewsEpisodes.mjs';
import {reconcileEpisodeRegistry} from '../../src/services/newsIntelligence/episodeRegistry.mjs';
import {projectNewsModule} from '../../src/services/newsIntelligence/consumerProjection.mjs';
import {prepareEventMentionIndex} from '../../src/services/newsIntelligence/eventMentionIndex.mjs';
import {createSpecialistProvider} from './specialist-provider.mjs';
import {diagnoseRelationships} from './pair-diagnostics.mjs';
const local=p=>JSON.parse(readFileSync(new URL('../../'+p,import.meta.url),'utf8'));
const earlier=local('benchmarks/news-intelligence/cnie05-earlier-edition-receipt.json'),lineage=local('benchmarks/news-intelligence/cnie03-lineage-receipt.json');
const later=local('benchmarks/news-intelligence/cnie02-typed-receipt.json');
const coverage=local('benchmarks/news-intelligence/cnie06-retrieval-coverage-receipt.json');
const ref=earlier.sourceCommit,read=p=>JSON.parse(execFileSync('git',['show',ref+':'+p],{encoding:'utf8',maxBuffer:64*1024*1024}));
const policy=local('config/news_intelligence.json'),specialistPolicy=local('config/insight_story_first.json');
const ledger=read('data/insight-story-first/manifest.json'),shards=ledger.shards.map(f=>read('data/insight-story-first/'+f));
const semanticByClock=new Map();
function semanticAt(referenceMs){
 const semanticRef=referenceMs===earlier.referenceMs?coverage.embeddingCommit:ref;
 if(!semanticByClock.has(semanticRef)){
  let index=null;try{index=JSON.parse(execFileSync('git',['show',semanticRef+':data/insight-story-first/semantic-index.json'],{encoding:'utf8',maxBuffer:64*1024*1024}));}catch(error){console.warn('Semantic archive unavailable:',semanticRef,error.message)}
  semanticByClock.set(semanticRef,index);
 }
 return semanticByClock.get(semanticRef);
}
const server=await createServer({configFile:false,server:{middlewareMode:true,watch:null},appType:'custom',logLevel:'error'});
const score=(episodes,labels)=>{
 const group=new Map(episodes.flatMap((e,i)=>e.anchorUrls.map(u=>[u,i]))),pairs=labels.flatMap((g,i)=>g.map(u=>({u,i})));
 const totals={tp:0,fp:0,fn:0,tn:0,missing:0},errors=[];
 for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++){
  const a=pairs[i],b=pairs[j];if(!group.has(a.u)||!group.has(b.u)){totals.missing++;continue}
  const expected=a.i===b.i,actual=group.get(a.u)===group.get(b.u),kind=expected?(actual?'tp':'fn'):(actual?'fp':'tn');totals[kind]++;
  if(kind==='fp'||kind==='fn')errors.push({kind,left:a.u,right:b.u});
 }
 return {...totals,precision:totals.tp/(totals.tp+totals.fp)||0,recall:totals.tp/(totals.tp+totals.fn)||0,errors};
};
const same=(a,b)=>JSON.stringify(a.episodes)===JSON.stringify(b.episodes);
const editions=[...new Set([...lineage.referenceMs,earlier.referenceMs])].sort((a,b)=>a-b),out=[];
let prior=null,cache=null,mentionCache=null;
try{
 for(const referenceMs of editions){
  const semantic=semanticAt(referenceMs);
  const reports=projectLedgerAt(shards,referenceMs,specialistPolicy.historyHours);
  const active=[...reports].sort((a,b)=>b.publishedAt-a.publishedAt||a.url.localeCompare(b.url)).slice(0,lineage.workloads[0].active);
  const mentionIndex=prepareEventMentionIndex({reports,policy:policy.mentionPolicy,previous:mentionCache});
  const raw=buildRawNeighborhoods({reports,activeUrls:active.map(r=>r.url),policy:policy.rawPolicy,mentionPolicy:policy.mentionPolicy,stopWords:policy.stopWords,frames:mentionIndex.frames});
  let start=performance.now();const baseline=resolveNewsEpisodes({reports,candidates:raw.candidates,policy}),baselineMs=performance.now()-start;
  start=performance.now();const provider=await createSpecialistProvider({server,reports,referenceMs,policy:specialistPolicy,semantic,activeUrls:active.map(r=>r.url),activeLimit:policy.specialistPolicy.retrievalLimit,previous:cache});
  const args={reports,candidates:raw.candidates,policy,specialistProvider:provider,sourceFrames:mentionIndex.frames},candidate=resolveNewsEpisodes(args),candidateMs=performance.now()-start;
  const reversed=resolveNewsEpisodes({...args,candidates:[...raw.candidates].reverse()});
  const cold=await createSpecialistProvider({server,reports,referenceMs,policy:specialistPolicy,semantic,activeUrls:active.map(r=>r.url),activeLimit:policy.specialistPolicy.retrievalLimit});
  const coldResult=resolveNewsEpisodes({...args,specialistProvider:cold,sourceFrames:null});
  const registry=reconcileEpisodeRegistry({prior,snapshot:{id:'archive:'+referenceMs,referenceMs},episodes:candidate.episodes,namespace:'cnie-shadow',retentionHours:specialistPolicy.historyHours});
  const by=new Map(registry.active.flatMap(e=>e.anchorUrls.map(u=>[u,e.id]))),before=new Map((prior?.active||[]).flatMap(e=>e.anchorUrls.map(u=>[u,e.id]))),shared=[...by.keys()].filter(u=>before.has(u));
  const projections=['annotate','distinct-episodes','coverage','following'].map(mode=>({mode,rows:projectNewsModule({registry,rankedRows:active,mode,limit:mode==='annotate'?active.length:10,followedIds:registry.active.slice(0,2).map(e=>e.id)})}));
  const labels=referenceMs===earlier.referenceMs?earlier.labels:later.raw.labeledUrls;
  const relationshipDiagnostics=diagnoseRelationships({labels,provider,candidate,frames:mentionIndex.frames,limit:policy.specialistPolicy.retrievalLimit,negativeLimit:100,acceptedTypes:policy.specialistPolicy.acceptedTypes});
  out.push({relationshipDiagnostics,referenceMs,reports:reports.length,active:active.length,baselineMs,candidateMs,baseline:score(baseline.episodes,referenceMs===earlier.referenceMs?earlier.labels:later.raw.labeledUrls),candidate:score(candidate.episodes,referenceMs===earlier.referenceMs?earlier.labels:later.raw.labeledUrls),
   mentionIndex:mentionIndex.metrics,retrieval:provider.metrics(),specialist:candidate.relationshipEvidence.specialist,reverseEqual:same(candidate,reversed),coldEqual:same(candidate,coldResult),sourceCustody:active.every(r=>by.has(r.url)),shared:shared.length,changed:shared.filter(u=>by.get(u)!==before.get(u)),projections:projections.map(p=>({mode:p.mode,count:p.rows.length,episodeIds:p.rows.map(r=>r.episodeId)}))});
  prior=registry;cache=provider.snapshot();mentionCache=mentionIndex.cache;
 }
 console.log(JSON.stringify({sourceCommit:ref,scope:'development replay; not independent adjudication, browser or live publication',editions:out},null,2));
}finally{await server.close()}
