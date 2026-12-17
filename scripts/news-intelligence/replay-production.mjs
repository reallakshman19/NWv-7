// Replay exact archived production data; no network or current-time dependence.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolveNewsEpisodes as resolveEpisodes} from '../../src/services/newsIntelligence/resolveNewsEpisodes.mjs';
const ref=process.argv[2]||'2487422a3203b2b500a74a7252b83fec2be0807c';
const read=path=>JSON.parse(execFileSync('git',['show',ref+':'+path],{maxBuffer:64*1024*1024,encoding:'utf8'}));
const root='public/newsdata/insight_story_first/';
const manifest=read(root+'manifest.json'),ledger=read('data/insight-story-first/manifest.json');
const candidates=read(root+manifest.candidatePool.file).stories;
const reports=ledger.shards.flatMap(f=>read('data/insight-story-first/'+f)).map(r=>({url:r.url,...r.versions.at(-1)}));
const policy=JSON.parse(readFileSync(new URL('../../config/news_intelligence.json',import.meta.url),'utf8'));
const result=resolveEpisodes({reports,candidates,policy});
const labels=JSON.parse(readFileSync(new URL('../../benchmarks/news-intelligence/cnie01-production-receipt.json',import.meta.url),'utf8')).developmentLabels;
const by=new Map(result.episodes.flatMap((e,i)=>e.candidateIds.map(id=>[id,i]))),truth=new Map(labels.flatMap((g,i)=>g.map(id=>[id,i])));
let tp=0,fp=0,fn=0,tn=0;const ids=[...truth.keys()].filter(id=>by.has(id));
for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){const t=truth.get(ids[i])===truth.get(ids[j]),p=by.get(ids[i])===by.get(ids[j]);if(t&&p)tp++;else if(t)fn++;else if(p)fp++;else tn++;}
console.log(JSON.stringify({ref,metrics:result.metrics,labels:ids.length,tp,fp,fn,tn,episodes:result.episodes,decisions:result.decisions},null,2));
