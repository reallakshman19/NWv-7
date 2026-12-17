import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolveNewsEpisodes} from '../../src/services/newsIntelligence/resolveNewsEpisodes.mjs';
import {extractEventMentions} from '../../src/services/newsIntelligence/eventMentions.mjs';
import {reconcileEpisodeRegistry} from '../../src/services/newsIntelligence/episodeRegistry.mjs';
import {applyIncidentAuthority,publicationEpisodeCores} from '../../src/services/insightIncidentAuthority.mjs';
// A read-only replay against a pinned, locally fetched archive; output goes to a caller-owned path.
const ref=process.argv[2],out=process.argv[3];
if(!/^[a-f0-9]{40}$/u.test(ref??'')||!out)throw Error('Usage: node scripts/news-intelligence/replay-incident-date-scope.mjs <archive commit SHA> <scratch JSON path>');
const read=path=>JSON.parse(execFileSync('git',['show',ref+':'+path],{maxBuffer:64*1024*1024,encoding:'utf8'}));
const reader='public/newsdata/insight_story_first/', store='data/insight-story-first/';
const manifest=read(reader+'manifest.json'),pool=read(reader+manifest.candidatePool.file),ledger=read(store+'manifest.json');
assert.equal(manifest.referenceMs,pool.referenceMs);
const rows=pool.stories, cutoff=manifest.referenceMs;
const reports=ledger.shards.flatMap(f=>read(store+f)).flatMap(r=>{
 const v=r.versions.filter(v=>Number.isFinite(v.firstObservedAt)&&v.firstObservedAt<=cutoff&&v.publishedAt<=cutoff).at(-1);
 return v?[{url:r.url,...v}]:[];
});
const policy=JSON.parse(readFileSync('config/news_intelligence.json','utf8'));
const audits=read(store+'relationship-audit.json').anchors;
const direct=new Map(audits.filter(a=>Array.isArray(a.edges)).map(a=>[a.anchorUrl,a.edges.filter(e=>e.leftUrl===a.anchorUrl)]));
const byUrl=new Map(reports.map(row=>[row.url,{row}]));
const specialistProvider={lookup:url=>byUrl.has(url)?url:null,prepared:byUrl,
 query:url=>({edges:direct.get(url)??[],retrieved:direct.get(url)?.length??0,semanticAvailable:false}),
 compare:(left,right)=>(direct.get(left)??[]).find(e=>e.rightUrl===right)??null};
assert(rows.every(r=>byUrl.has(r.anchorUrl)),'fresh archive missing at least one candidate at cutoff');
const input=JSON.stringify(rows);
const frames=new Map(reports.map(r=>[r.url,extractEventMentions(r,policy.mentionPolicy)]));
const result=resolveNewsEpisodes({reports,candidates:rows,policy,specialistProvider,sourceFrames:frames});
const episodes=publicationEpisodeCores(result.episodes,rows);
const registry=reconcileEpisodeRegistry({snapshot:{id:'archive:'+ref,referenceMs:cutoff},episodes,namespace:'cnie-insight',retentionHours:72});
const view=applyIncidentAuthority(rows,registry);
const custody=r=>[r.id,r.rankAnchors,r.memberUrls,r.detail];
assert.equal(JSON.stringify(rows),input);
assert.deepEqual(view.stories.map(custody),rows.map(custody));
const pairs=new Set();
for(const a of view.stories)for(const b of view.stories)if(a.id<b.id&&a.issueGroup===b.issueGroup)pairs.add(JSON.stringify([a.id,b.id]));
const dates=Object.fromEntries([...frames].flatMap(([u,f])=>{const d=f.parentIncidents.filter(x=>x.occurrenceDate).map(x=>[x.site,x.unit,x.occurrenceDate]);return d.length?[[u,d]]:[]}));
const receipt={ref,cutoff,briefings:rows.length,reports:reports.length,auditedAnchors:direct.size,custodyPreserved:true,groups:new Set(view.stories.map(r=>r.issueGroup)).size,coreCount:episodes.length,
 pairs:[...pairs].sort(),dates,mining:view.stories.filter(r=>/Asansol|Chinakuri|Bengal.*mine/i.test(r.title)).map(r=>[r.id,r.issueGroup])};
writeFileSync(out,JSON.stringify(receipt));
console.log(JSON.stringify({...receipt,pairs:receipt.pairs.length,dates:Object.keys(dates).length,mining:receipt.mining.length}));
