import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {decide,readPolicy,snapshotStamps} from './dataset_recovery.mjs';
const policy=await readPolicy(),repo='example/project',now=Date.parse('2026-12-09T12:57:00Z'),MIN=60000;
const insight=policy.producers.find(p=>p.workflow==='insight_refresh.yml');
const run=(age,conclusion='success',status='completed',event='schedule')=>({head_branch:'main',head_repository:{full_name:repo},event,status,conclusion,updated_at:new Date(now-age*MIN).toISOString()});
const check=(spec,runs,ages,enabled=true)=>decide(spec,runs,ages.map(a=>now-a*MIN),{repo,now,policy,enabled});
test('C1: all twelve due independent collectors can recover after a missed schedule',()=>{
 assert.equal(policy.producers.length,12);
 for(const p of policy.producers)assert.equal(check(p,[],p.snapshots.map(()=>p.staleMinutes+1)).dispatch,true,p.workflow);
});
test('C2: failed publication reacquires on Main after cooldown; an active attempt prevents duplication',()=>{
 assert.equal(check(insight,[run(40,'failure')],[5,5]).reason,'failed_attempt_reacquire');
 assert.equal(check(insight,[run(5,'failure')],[400,400]).reason,'failure_cooldown');
 assert.equal(check(insight,[run(40,'failure'),run(1,null,'queued','workflow_dispatch')],[400,400]).reason,'active_run');
});
test('C3: recent successful workflow does not make stale bytes fresh or trigger a hot loop',()=>{
 assert.equal(check(insight,[run(5)],[400,400]).reason,'stale_after_recent_attempt');
 assert.equal(check(insight,[run(181)],[400,400]).reason,'snapshot_overdue');
 assert.equal(check(insight,[run(181)],[10,10]).reason,'snapshot_recent');
});
test('C4: each further failure in a row waits longer, up to one normal interval',()=>{
 const upAhead=policy.producers.find(p=>p.workflow==='upahead_refresh.yml'),failures=(count,age)=>Array.from({length:count},(_,i)=>run(age+i*60,'failure'));
 assert.equal(check(upAhead,[...failures(2,40),run(400)],[400]).reason,'failure_cooldown');
 assert.equal(check(upAhead,[...failures(2,61),run(400)],[400]).reason,'failed_attempt_reacquire');
 assert.equal(check(upAhead,failures(9,170),[900]).reason,'failure_cooldown');
 assert.equal(check(upAhead,failures(9,181),[900]).reason,'failed_attempt_reacquire');
});
test('every collector that finishes on Main also triggers the overdue check',async()=>{
 const obs=await readFile(new URL('../.github/workflows/observability-history.yml',import.meta.url),'utf8');
 const listed=obs.split('workflow_run:')[1].split('branches:')[0].match(/(?<=- ).+/g).sort();
 const names=await Promise.all(policy.producers.map(async p=>(await readFile(new URL('../.github/workflows/'+p.workflow,import.meta.url),'utf8')).match(/^name: (.+)$/m)[1].trim()));
 assert.deepEqual(listed,[...names,'Deploy web app to GitHub Pages'].sort());
 assert.doesNotMatch(listed.join(),/observability/i,'it must not trigger itself');
 assert.match(obs,/workflow_run\.head_repository\.full_name == github\.repository/);
 assert.match(obs,/workflow_run\.event != 'workflow_run'/,'Insight follows this workflow; no mutual loop');
 assert.match(obs,/env\.RECOVERY_STARTED != ''[\s\S]+node scripts\/publish_recovered_data\.mjs/);
});
test('G1: stale Travel or Civic city or missing timestamp is not hidden by other fresh cities',()=>{
 const travel=policy.producers.find(p=>p.workflow==='travel-local-news.yml');
 assert.equal(check(travel,[],[10,10,500,10]).dispatch,true);
 const civic=policy.producers.find(p=>p.workflow==='civic_refresh.yml');
 assert.equal(check(civic,[],[5,5,90]).dispatch,true);
 assert.equal(decide(travel,[],[now,NaN,now,now],{repo,now,policy}).reason,'snapshot_missing_or_invalid');
});
test('G2: independent failures, optional mirror, foreign and PR runs, unavailable history',()=>{
 const mirror=policy.producers.find(p=>p.optional==='mirror');
 assert.equal(check(mirror,[],[1000],false).reason,'not_configured');
 assert.equal(decide(insight,null,[now,now],{repo,now,policy}).reason,'history_unavailable');
 assert.equal(check(insight,[{...run(1,null,'queued'),head_repository:{full_name:'foreign/project'}},run(1,null,'queued','pull_request')],[500,500]).dispatch,true);
});
test('configured twelve workflows exist and have schedule, manual dispatch, and shared publisher',async()=>{
 for(const p of policy.producers){
   const yaml=await readFile(new URL('../.github/workflows/'+p.workflow,import.meta.url),'utf8');
   assert.match(yaml,/workflow_dispatch:/,p.workflow);
   assert.match(yaml,/schedule:/,p.workflow);
   assert.match(yaml,/bash scripts\/publish_data_commit\.sh/,p.workflow);
   assert.equal((await snapshotStamps(p)).length,p.snapshots.length);
 }
});
test('reuse one existing trusted scheduled runner, do not add recovery jobs or give PR builds Actions write',async()=>{
 const obs=await readFile(new URL('../.github/workflows/observability-history.yml',import.meta.url),'utf8');
 const pages=await readFile(new URL('../.github/workflows/pages-web-deploy.yml',import.meta.url),'utf8');
 assert.match(obs,/jobs:\s+publish:[\s\S]+actions: write[\s\S]+node scripts\/dataset_recovery\.mjs --apply/);
 assert.doesNotMatch(obs,/^  recover-datasets:/m);
 assert.doesNotMatch(pages,/dataset_recovery\.mjs|actions: write/);
});

test('R03: seven repeated software suites are code-change CI only, runtime checks and Main ownership remain',async()=>{
 const files=["daily_brief.yml","buzz_rolling_retention.yml","insight_refresh.yml","retail_offers_refresh.yml","sections_cloudflare_mirror.yml","sections_snapshot_recovery.yml","upahead_refresh.yml"];
 for(const name of files){
   const yaml=await readFile(new URL('../.github/workflows/'+name,import.meta.url),'utf8');
   const cert=yaml.split('\n  certify:\n')[1].split(/\n  [a-z-]+:\n/)[0];
   const production=yaml.split(/\n  (?:refresh|publish|mirror):\n/).at(-1);
   if(name==='insight_refresh.yml'){
     assert.match(cert,/if: github\.event_name == 'pull_request'/,name);
     assert.doesNotMatch(production,/needs:\s*certify|needs\.certify\.result/,name);
     assert.match(production,/id: native_contract\s+continue-on-error: true/,name);
     assert.match(production,/id: acquire_publishers\s+continue-on-error: true/,name);
     assert.match(production,/NATIVE_ACQUISITION_OUTCOME.*success.*NATIVE_CONTRACT_OUTCOME.*success/,name);
     assert.match(production,/STORY_FIRST_READER_OUTCOME.*success.*git add -A -- public\/newsdata\/insight_story_first/,name);
   }else{
     assert.match(cert,/if: github\.event_name == 'pull_request' \|\| github\.event_name == 'push'/,name);
     assert.match(production,/!cancelled\(\) && \(needs\.certify\.result == 'success'/,name);
     assert.match(production,/needs\.certify\.result == 'skipped' && contains\(fromJSON\('\["schedule","workflow_dispatch","workflow_run"\]'\), github\.event_name\)/,name);
   }
   assert.match(production,/github\.ref == 'refs\/heads\/main'/,name);
   assert.match(production,/bash scripts\/publish_data_commit\.sh/,name);
 }
 const sections=await readFile(new URL('../.github/workflows/sections_snapshot_recovery.yml',import.meta.url),'utf8');
 const refresh=sections.split('\n  refresh:\n')[1];
 assert.match(refresh,/head_repository\.full_name == github\.repository/);
 assert.match(refresh,/check_sections_recovery_gate\.py/);
});

test('R04: all twelve producers and the recovery dispatcher respect explicit consumer-only mode',async()=>{
 for(const p of policy.producers){
   const yaml=await readFile(new URL('../.github/workflows/'+p.workflow,import.meta.url),'utf8');
   assert.match(yaml,/vars\.DATA_ACQUISITION_MODE != 'consumer'/,p.workflow);
   assert.match(yaml,/github\.ref == 'refs\/heads\/main'/,p.workflow);
 }
 const obs=await readFile(new URL('../.github/workflows/observability-history.yml',import.meta.url),'utf8');
 assert.match(obs,/name: Reconcile missed dataset acquisitions \(advisory\)\s+if: vars\.DATA_ACQUISITION_MODE != 'consumer'/);
});

// Missing LSIE must trigger existing recovery even if native acquisition is fresh.
test('Insight recovery observes its independent publication, including trusted push attempts',()=>{
 assert.equal(insight.snapshots.length,2);
 assert.equal(check(insight,[],[10,NaN]).reason,'snapshot_missing_or_invalid');
 assert.equal(check(insight,[run(1,null,'in_progress','push')],[10,NaN]).reason,'active_run');
 assert.equal(check(insight,[run(5,'success','completed','push')],[10,NaN]).reason,'stale_after_recent_attempt');
 assert.equal(check(insight,[run(181,'success','completed','push')],[10,NaN]).dispatch,true);
 assert.equal(check(insight,[run(181,'success','completed','push')],[10,10]).dispatch,false);
});
