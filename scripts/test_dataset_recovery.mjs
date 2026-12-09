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
 assert.equal(check(insight,[run(40,'failure')],[5]).reason,'failed_attempt_reacquire');
 assert.equal(check(insight,[run(5,'failure')],[400]).reason,'failure_cooldown');
 assert.equal(check(insight,[run(40,'failure'),run(1,null,'queued','workflow_dispatch')],[400]).reason,'active_run');
});
test('C3: recent successful workflow does not make stale bytes fresh or trigger a hot loop',()=>{
 assert.equal(check(insight,[run(5)],[400]).reason,'stale_after_recent_attempt');
 assert.equal(check(insight,[run(181)],[400]).reason,'snapshot_overdue');
 assert.equal(check(insight,[run(181)],[10]).reason,'snapshot_recent');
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
 assert.equal(decide(insight,null,[now],{repo,now,policy}).reason,'history_unavailable');
 assert.equal(check(insight,[{...run(1,null,'queued'),head_repository:{full_name:'foreign/project'}},run(1,null,'queued','pull_request')],[500]).dispatch,true);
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
