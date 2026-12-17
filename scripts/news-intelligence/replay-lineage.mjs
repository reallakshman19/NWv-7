import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {buildRawNeighborhoods} from '../../src/services/newsIntelligence/rawNeighborhoods.mjs';
import {resolveNewsEpisodes} from '../../src/services/newsIntelligence/resolveNewsEpisodes.mjs';
import {reconcileEpisodeRegistry} from '../../src/services/newsIntelligence/episodeRegistry.mjs';
import {projectNewsModule} from '../../src/services/newsIntelligence/consumerProjection.mjs';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
const receipt=JSON.parse(readFileSync(new URL('../../benchmarks/news-intelligence/cnie03-lineage-receipt.json',import.meta.url),'utf8'));
const policy=JSON.parse(readFileSync(new URL('../../config/news_intelligence.json',import.meta.url),'utf8'));
const ref=receipt.sourceCommit,read=p=>JSON.parse(execFileSync('git',['show',ref+':'+p],{encoding:'utf8',maxBuffer:64*1024*1024}));
const ledger=read('data/insight-story-first/manifest.json'),shards=ledger.shards.map(f=>read('data/insight-story-first/'+f));
const historyHours=read('config/insight_story_first.json').historyHours;
const states=[];let prior=null;
for(const referenceMs of receipt.referenceMs){
 const reports=projectLedgerAt(shards,referenceMs,historyHours);
 const active=[...reports].sort((a,b)=>b.publishedAt-a.publishedAt||a.url.localeCompare(b.url)).slice(0,receipt.workloads[0].active);
 const raw=buildRawNeighborhoods({reports,activeUrls:active.map(x=>x.url),policy:policy.rawPolicy,mentionPolicy:policy.mentionPolicy,stopWords:policy.stopWords});
 const resolved=resolveNewsEpisodes({reports,candidates:raw.candidates,policy});
 const registry=reconcileEpisodeRegistry({prior,snapshot:{id:'archive:'+referenceMs,referenceMs},episodes:resolved.episodes,namespace:'cnie-shadow',retentionHours:historyHours});
 states.push({active,registry,resolved});prior=registry;
}
const [a,b]=states,old=new Map(a.registry.active.flatMap(e=>e.anchorUrls.map(u=>[u,e.id]))),next=new Map(b.registry.active.flatMap(e=>e.anchorUrls.map(u=>[u,e.id]))),shared=[...next.keys()].filter(u=>old.has(u));
const modes=['annotate','distinct-episodes','coverage','following'];
const top=projectNewsModule({registry:b.registry,rankedRows:b.active,mode:'distinct-episodes',limit:10});
const projections=modes.map(mode=>({mode,rows:projectNewsModule({registry:b.registry,rankedRows:b.active,mode,limit:mode==='annotate'?b.active.length:10,followedIds:top.slice(0,2).map(x=>x.episodeId)} )}));
console.log(JSON.stringify({ref,shared:shared.length,stable:shared.filter(u=>old.get(u)===next.get(u)).length,changed:shared.filter(u=>old.get(u)!==next.get(u)).map(u=>({url:u,from:old.get(u),to:next.get(u)})),registry:b.registry,projections:projections.map(x=>({mode:x.mode,count:x.rows.length,ids:x.rows.map(r=>r.episodeId)}))},null,2));
