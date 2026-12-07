import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeProducerRun,mergeRuns,summarizeRuns,reconstructRunIncidents,buildProducerHistory,collectProducerRuns,summarizePublication} from './observability_producer_history.mjs';
const repo='owner/repo',workflow='breaking_refresh.yml',now=Date.parse('2026-12-07T12:00:00Z');
const raw=(id,attempt,conclusion,stamp='2026-12-07T10:00:00Z')=>({id,run_attempt:attempt,conclusion,status:'completed',head_branch:'main',head_repository:{full_name:repo},event:'schedule',updated_at:stamp,created_at:stamp,run_started_at:stamp,head_sha:'a'.repeat(40)});
test('producer history excludes PRs, foreign repos, unfinished runs and arbitrary payloads',()=>{
 const row=normalizeProducerRun({...raw(1,1,'success'),private:'secret'},workflow,repo);assert.equal(row.id,'1:1');assert.equal(row.private,undefined);
 for(const patch of [{event:'pull_request'},{head_repository:{full_name:'other/repo'}},{status:'in_progress'},{head_branch:'feature'}])assert.equal(normalizeProducerRun({...raw(1,1,'success'),...patch},workflow,repo),null);
});
test('attempt idempotency, actual recovery and observed-only denominators',()=>{
 const rows=[raw(1,1,'failure'),raw(1,2,'cancelled','2026-12-07T10:01:00Z'),raw(2,1,'success','2026-12-07T10:02:00Z')].map(r=>normalizeProducerRun(r,workflow,repo));
 const merged=mergeRuns(rows,[rows[0]],{now});assert.equal(merged.length,3);
 const [summary]=summarizeRuns(merged);assert.equal(summary.observed,3);assert.equal(summary.observedSuccessRate,.5);assert.equal(summary.other,1);
 const [incident]=reconstructRunIncidents(merged);assert.equal(incident.state,'recovered');assert.equal(incident.recoveryRunId,2);
 const data=buildProducerHistory(merged,[],now);assert.equal(data.days.length,1);assert.equal(data.manifest.days[0].observed,3);assert.match(data.manifest.basis,/not provider/);
});
test('source failures are reported without discarding prior observations',async()=>{
 const result=await collectProducerRuns({repo,token:'test-token',now,fetcher:async url=>url.includes(workflow)?{ok:true,json:async()=>({workflow_runs:[raw(1,1,'success')]})}:{ok:false,status:503}});
 assert.equal(result.rows.length,1);assert.ok(result.coverage.some(x=>x.error==='HTTP_503'&&!x.complete));assert.ok(result.coverage.some(x=>x.workflow===workflow&&x.complete));
});

test('snapshot evidence preserves zero and never exports content or error text',()=>{
 const row=summarizePublication('breaking',{fetchedAt:123456,breaking:[],scan:{attemptedAt:123456,status:'partial',successfulFeeds:0,expectedFeeds:8,errors:'private text'}});
 assert.equal(row.outputCount,0);assert.equal(row.successfulCount,0);assert.equal(row.status,'partial');assert.equal(row.errors,undefined);assert.equal(row.breaking,undefined);
});

test('publication metadata follows current Insight, Sections, Newspaper, Up Ahead and offers contracts',()=>{
 const insight=summarizePublication('insight',{stories:[{title:'not exported'},{}],acquisitionSummary:{successfulSources:15,failedSources:1}});assert.equal(insight.outputCount,2);assert.equal(insight.successfulCount,15);assert.equal(insight.stories,undefined);
 assert.equal(summarizePublication('sections',{sections:{world:[{},{}],india:[{}]}}).outputCount,3);
 const newspaper=summarizePublication('newspaper',{lastUpdated:'2026-12-07T08:24:28Z',sourceStatus:{THE_HINDU:{currentCount:29,previewCount:24},DAILY_THANTHI:{currentCount:10,previewCount:10},OTHER:{currentCount:900}}});assert.equal(newspaper.outputCount,39);assert.equal(newspaper.publishers.length,2);
 assert.equal(summarizePublication('upAhead',{items:[{}],acquisitionSummary:{successfulSources:37,attemptedSources:38}}).expectedCount,38);assert.equal(summarizePublication('offers',{items:[],successfulRetailers:['a']}).outputCount,0);
});

test('reconstructs missing earlier attempts without treating latest rerun as entire history',async()=>{
 const calls=[];const fetcher=async url=>{calls.push(url);return {ok:true,json:async()=>url.includes('/attempts/1')?raw(7,1,'failure','2026-12-07T09:00:00Z'):url.includes(workflow)?{total_count:1,workflow_runs:[raw(7,2,'success')]}:{total_count:0,workflow_runs:[]}};};
 const r=await collectProducerRuns({repo,token:'test-token',now,fetcher});const merged=mergeRuns([],r.rows,{now});assert.deepEqual(merged.map(x=>x.id),['7:1','7:2']);assert.equal(reconstructRunIncidents(merged)[0].state,'recovered');assert.equal(r.coverage[0].attemptFetched,1);assert.equal(r.coverage[0].attemptMissing,0);
 const again=await collectProducerRuns({repo,token:'test-token',now,fetcher,priorRows:merged});assert.equal(again.coverage[0].attemptKnown,1);assert.equal(calls.filter(x=>x.includes('/attempts/1')).length,1);
});
test('reports incomplete attempts and partial lists rather than assuming completeness',async()=>{
 const r=await collectProducerRuns({repo,token:'test-token',now,maxAttemptRequests:0,fetcher:async url=>({ok:true,json:async()=>url.includes(workflow)?{total_count:2,workflow_runs:[raw(8,3,'success')]}:{total_count:0,workflow_runs:[]}})});
 assert.equal(r.coverage[0].complete,false);assert.equal(r.coverage[0].error,'PARTIAL_LIST');assert.equal(r.coverage[0].attemptMissing,2);
});
test('does not overwrite a later recorded attempt with earlier metadata',()=>{const newer=normalizeProducerRun(raw(1,1,'success','2026-12-07T11:00:00Z'),workflow,repo),older=normalizeProducerRun(raw(1,1,'failure','2026-12-07T09:00:00Z'),workflow,repo);assert.equal(mergeRuns([newer],[older],{now})[0].conclusion,'success');});
