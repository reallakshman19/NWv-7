// Real production falsifiers. Run: node scripts/news-intelligence/check-production.mjs
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolveNewsEpisodes as resolveEpisodes} from '../../src/services/newsIntelligence/resolveNewsEpisodes.mjs';
const receipt=JSON.parse(readFileSync(new URL('../../benchmarks/news-intelligence/cnie01-production-receipt.json',import.meta.url),'utf8'));
const read=p=>JSON.parse(execFileSync('git',['show',receipt.sourceCommit+':'+p],{encoding:'utf8',maxBuffer:64*1024*1024}));
const root='public/newsdata/insight_story_first/',manifest=read(root+'manifest.json'),ledger=read('data/insight-story-first/manifest.json');
const candidates=read(root+manifest.candidatePool.file).stories,reports=ledger.shards.flatMap(f=>read('data/insight-story-first/'+f)).map(r=>({url:r.url,...r.versions.at(-1)}));
const policy=JSON.parse(readFileSync(new URL('../../config/news_intelligence.json',import.meta.url),'utf8'));
const run=(extra={})=>resolveEpisodes({reports,candidates,policy,...extra});
const a=run(),b=run({reports:[...reports].reverse(),candidates:[...candidates].reverse()});
const groups=new Map(a.episodes.flatMap((e,i)=>e.candidateIds.map(id=>[id,i]))),labels=receipt.developmentLabels;
const count=g=>new Set(g.map(id=>groups.get(id))).size;
const local=[labels[8][0],labels[9][0]],byId=new Map(candidates.map(x=>[x.id,x])),byUrl=new Map(reports.map(x=>[x.url,x]));
const evidence=local.map(id=>{const r=byUrl.get(byId.get(id).anchorUrl);return {url:r.url,title:r.title,summary:r.summary}});
const constrained=run({cannotLinks:[{leftId:local[0],rightId:local[1],evidence}]});
const checks={asansol:count(labels[0])===1,azure:count(labels[1])===1,mineFactorySeparation:groups.get(labels[0][0])!==groups.get(labels[3][0]),mineChemicalSeparation:groups.get(labels[0][0])!==groups.get(labels[5][0]),automaticLocalSeparation:count(local)===2,explicitSourceConflictRespected:!constrained.episodes.some(e=>local.every(id=>e.candidateIds.includes(id))),orderInvariant:JSON.stringify(a.episodes)===JSON.stringify(b.episodes),custody:a.episodes.every(e=>e.candidateIds.every(id=>byId.get(id).memberUrls.every(u=>e.sourceUrls.includes(u))))};
console.log(JSON.stringify({checks,warning:checks.automaticLocalSeparation?null:'Known automatic contradiction-extraction failure; no claim of production readiness'},null,2));
