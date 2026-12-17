import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {resolveNewsEpisodes} from '../../src/services/newsIntelligence/resolveNewsEpisodes.mjs';
import {reconcileEpisodeRegistry} from '../../src/services/newsIntelligence/episodeRegistry.mjs';
import {applyIncidentAuthority,publicationEpisodeCores} from '../../src/services/insightIncidentAuthority.mjs';
import {selectDistinctIssues} from '../../src/services/insightIssuePresentation.mjs';
const ref='2487422a3203b2b500a74a7252b83fec2be0807c';
const read=path=>JSON.parse(execFileSync('git',['show',ref+':'+path],{maxBuffer:64*1024*1024,encoding:'utf8'}));
const reader='public/newsdata/insight_story_first/', store='data/insight-story-first/';
const manifest=read(reader+'manifest.json'),pool=read(reader+manifest.candidatePool.file),ledger=read(store+'manifest.json');
const rows=pool.stories;
const reports=ledger.shards.flatMap(f=>read(store+f)).map(r=>({url:r.url,...r.versions.at(-1)}));
const policy=JSON.parse(readFileSync('config/news_intelligence.json','utf8'));
const oldRows=manifest.stories.slice(1,6),expectedIds=new Set(oldRows.map(x=>x.id));
assert.equal(expectedIds.size,5);
const before=JSON.stringify(rows);
// Replay the publisher's actual historical edges through the same reciprocal adapter.
const audits=read(store+'relationship-audit.json').anchors;
const direct=new Map(audits.filter(a=>Array.isArray(a.edges)).map(a=>[a.anchorUrl,a.edges.filter(e=>e.leftUrl===a.anchorUrl)]));
const byUrl=new Map(reports.map(row=>[row.url,{row}]));
const specialistProvider={
 lookup:url=>byUrl.has(url)?url:null,
 prepared:byUrl,
 query:url=>({edges:direct.get(url)??[],retrieved:direct.get(url)?.length??0,semanticAvailable:false}),
 compare:(left,right)=>(direct.get(left)??[]).find(e=>e.rightUrl===right)??null,
};
const result=resolveNewsEpisodes({reports,candidates:rows,policy,specialistProvider});
const episodes=publicationEpisodeCores(result.episodes,rows);
const registry=reconcileEpisodeRegistry({snapshot:{id:'archive:'+ref,referenceMs:manifest.referenceMs},episodes,namespace:'cnie-insight',retentionHours:72});
const projection=applyIncidentAuthority(rows,registry);
const groups=new Map();
for(const row of projection.stories)if(expectedIds.has(row.id)) {
 const key=row.issueGroup;
 groups.set(key,[...(groups.get(key)||[]),row.id]);
}
assert.equal(JSON.stringify(rows),before,'ranked input mutated');
assert.equal([...groups.values()].flat().length,5,'published evidence lost');
assert.deepEqual(projection.stories.map(r=>[r.id,r.rankAnchors,r.memberUrls,r.detail]),rows.map(r=>[r.id,r.rankAnchors,r.memberUrls,r.detail]));
const summaries=selectDistinctIssues(projection.stories,10);
const manifestCandidate={...manifest,stories:summaries,incidentAuthority:{mode:'source-supported',archive:ref,verifiedBriefings:projection.verifiedBriefings,verifiedEpisodes:projection.verifiedEpisodes}};
const receipt={ref,relationshipInput:'archived-publisher-audit',originalCards:5,remainingGroups:groups.size,knownFive:[...groups.values()],
 allExistingBriefingsAndSourcesPreserved:true,mainPublicationProduced:false,attachedSourceSupportedReports:result.relationshipEvidence.parentIncidentAttachments?.length??0,
 fiveToOne:groups.size===1,verifiedBriefings:projection.verifiedBriefings,verifiedEpisodes:projection.verifiedEpisodes};
const dir=process.argv[2];
if(dir){
 mkdirSync(dir,{recursive:true});
 writeFileSync(join(dir,'candidate-manifest.json'),JSON.stringify(manifestCandidate));
 writeFileSync(join(dir,'incident-replay.json'),JSON.stringify(receipt,null,2));
}
console.log(JSON.stringify(receipt,null,2));

