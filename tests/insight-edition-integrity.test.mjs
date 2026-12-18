import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {projectEditionIntegrity} from '../scripts/insight-story-first/edition-integrity.mjs';
import {mainRankSourceClocks} from '../src/services/newsIntelligence/insightFreshness.mjs';
import {selectDistinctIssues} from '../src/services/insightIssuePresentation.mjs';
import {classifyEditionFreshness} from '../src/services/newsIntelligence/editionFreshness.mjs';

const read=p=>JSON.parse(readFileSync(p,'utf8'));
const folder='public/newsdata/insight_story_first/';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const gitBytes=(revision,path)=>execFileSync('git',['show',revision+':'+path],{maxBuffer:32*1024*1024});
const pin=read('benchmarks/insight/edition-integrity-pin.json');
const manifestBytes=gitBytes(pin.commit,folder+'manifest.json');
assert.equal(digest(manifestBytes),pin.manifestSha256,'Historical manifest custody');
const manifest=JSON.parse(manifestBytes);
const bytes=gitBytes(pin.commit,folder+manifest.candidatePool.file);
assert.equal('candidates-'+digest(bytes)+'.json',manifest.candidatePool.file);
const ledgerBytes=gitBytes(pin.commit,'data/insight-story-first/rank-ledger.json');
assert.equal(digest(ledgerBytes),pin.rankLedgerSha256,'Historical rank ledger custody');
const pool=JSON.parse(bytes),ledger=JSON.parse(ledgerBytes);
const rankPolicy=read('config/insight_ranked_briefing.json');
const referenceMs=manifest.referenceMs;
const source=mainRankSourceClocks(ledger.editions,referenceMs,rankPolicy.candidateLimit);
const input={candidates:pool.stories,rankLedger:ledger.editions,registry:null,verifiedUpdates:[],decisionAt:referenceMs,rankPolicy,agePolicy:pool.agePolicy};
const run=extra=>projectEditionIntegrity({...input,...extra});
const result=run({});
const old=pool.stories.find(r=>source.has(r.anchorUrl)&&referenceMs-source.get(r.anchorUrl)>48*3600000);
const fresh=result.ranked.find(r=>r.eligibility.reason==='within-window');
assert.ok(old&&fresh,'Genuine archive must supply both old and eligible stories');

test('critical: the stale archive lead cannot rank based on importance or related coverage',()=>{
 const modified=pool.stories.map(r=>r.id===old.id?{...r,editorialScore:{...r.editorialScore,score:1}}:r);
 assert.ok(!run({candidates:modified}).ranked.some(r=>r.id===old.id));
 const flagged=manifest.stories.find(r=>r.anchorUrl?.includes('asian-stocks-edge-lower-on-ai-jitters'));
 if(flagged)assert.ok(!result.ranked.some(r=>r.id===flagged.id));
});
test('critical: renewed Main appearance cannot reset original publication age',()=>{
 const oldRow=ledger.editions.flatMap(e=>e.rows).find(r=>r.url===old.anchorUrl);
 assert.ok(oldRow);
 // Controlled intervention on a genuine source/rank row; not a historical observation.
 const repeated={...ledger.editions.at(-1),rankedAt:referenceMs,rows:[oldRow]};
 assert.ok(!run({rankLedger:[...ledger.editions,repeated]}).ranked.some(r=>r.id===old.id));
});
test('critical: no admission with missing dated Main source authority',()=>{
 const stripped=ledger.editions.map(e=>({...e,rows:e.rows.map(r=>r.url===fresh.anchorUrl?{...r,source:undefined}:r)}));
 assert.ok(!run({rankLedger:stripped}).ranked.some(r=>r.id===fresh.id));
});
test('critical: observed-after-cutoff material change cannot reopen expired coverage',()=>{
 const receipt={anchorUrl:old.anchorUrl,updateUrl:fresh.anchorUrl,eventId:'controlled-invalid',firstReportedAt:referenceMs-1,observedAt:referenceMs+1};
 const output=run({verifiedUpdates:[receipt]});
 assert.ok(!output.ranked.some(r=>r.id===old.id));
 assert.ok(!output.ranked.some(r=>r.eligibility.reason==='verified-material-update'));
});
test('critical: no exact authority means no new verified occurrence merges',()=>{
 const output=run({registry:{active:[]}});
 assert.equal(output.incident.verifiedBriefings,0);
 const groups=new Map(pool.stories.map(r=>[r.id,r.issueGroup]));
 for(const row of output.ranked)assert.ok(output.ranked.filter(x=>x.issueGroup===row.issueGroup).every(x=>groups.get(x.id)===groups.get(row.id)));
});
test('general: input Main rank order and all eligible detail references preserved',()=>{
 const before=JSON.stringify(ledger.editions),after=run({});
 assert.equal(JSON.stringify(ledger.editions),before);
 assert.ok(after.ranked.every(r=>pool.stories.some(p=>p.id===r.id&&p.detail===r.detail)));
 assert.equal(new Set(after.ranked.map(r=>r.id)).size,after.ranked.length);
 assert.ok(selectDistinctIssues(after.ranked,rankPolicy.storyLimit).length<=rankPolicy.storyLimit);
});
test('general: every eligible lead has a real bounded source clock',()=>{
 for(const row of result.ranked){
  assert.equal(row.eligibility.reason,'within-window');
  assert.ok(source.get(row.anchorUrl)<=referenceMs);
  assert.ok(referenceMs-row.eligibility.basis<=48*3600000);
 }
});
test('freshness: distinguish actual archive clocks from controlled acquisition/publication/reader failures',()=>{
 const clock=manifest.referenceMs;
 const status={version:1,checkedAt:clock,attemptedAt:clock,nativeAcquiredAt:clock,mainAcquiredAt:clock,
  ledgerReferenceMs:clock,manifestReferenceMs:clock,decisionAt:clock,
  acquisitionOutcome:'success',projectionOutcome:'success',manifestSha256:digest(manifestBytes)};
 const base={status,manifest:{...manifest,editionIntegrity:{decisionAt:clock}},observedAt:clock,readerDigest:status.manifestSha256,maxAgeHours:8};
 assert.deepEqual(Object.values(classifyEditionFreshness(base)).slice(0,3),['current','current','current']);
 assert.equal(classifyEditionFreshness({...base,status:{...status,acquisitionOutcome:'failure'}}).acquisition,'stale');
 assert.equal(classifyEditionFreshness({...base,status:{...status,projectionOutcome:'failure'}}).publication,'stale');
 assert.equal(classifyEditionFreshness({...base,cached:true}).reader,'stale');
 assert.equal(classifyEditionFreshness({...base,readerDigest:'0'.repeat(64)}).reader,'stale');
 assert.equal(classifyEditionFreshness({...base,status:null}).publication,'unknown');
 assert.equal(classifyEditionFreshness({...base,observedAt:clock+9*3600000}).reader,'stale');
});

test('parallel seal receipt ordering preserves generation and independently detects publication lag',async()=>{
 const {compareEditionStatus,editionStatusClock}=await import('../src/services/newsIntelligence/editionFreshness.mjs');
 // Actual F-series A and B acquisition/seal clocks; explicit controlled variations.
 const a={version:1,checkedAt:1797599847181,nativeAcquiredAt:1797599369462,mainAcquiredAt:1797599391096,ledgerReferenceMs:1797599391096,manifestReferenceMs:1797599391096,decisionAt:1797599836903,acquisitionOutcome:'success',projectionOutcome:'success',manifestSha256:'633cd42e7696deb81d6d5c39123cda4120d41d0f244010f99c172dc907f2ec91'};
 const b={version:1,checkedAt:1797599846407,nativeAcquiredAt:1797599482813,mainAcquiredAt:1797599505661,ledgerReferenceMs:1797599505661,manifestReferenceMs:1797599505661,decisionAt:1797599836969,acquisitionOutcome:'success',projectionOutcome:'success',manifestSha256:'4fdf603e675bc2e7c864ff512ad03c9e30236299d66d6e5c4d04781e8959869d'};
 assert.ok(a.checkedAt>b.checkedAt&&editionStatusClock(b)>editionStatusClock(a));
 assert.ok(compareEditionStatus(b,a)>0);
 assert.ok(compareEditionStatus({...a,checkedAt:b.checkedAt+100000},b)<0);
 assert.ok(compareEditionStatus({...b,checkedAt:b.checkedAt+1000,acquisitionOutcome:'failure'},b)>0);
 const base={manifest:{referenceMs:b.manifestReferenceMs,editionIntegrity:{decisionAt:b.decisionAt}},status:b,readerDigest:b.manifestSha256,observedAt:a.checkedAt+1,maxAgeHours:6};
 assert.equal(classifyEditionFreshness(base).reader,'current');
 assert.equal(classifyEditionFreshness({...base,status:{...b,nativeAcquiredAt:b.manifestReferenceMs+1}}).publication,'stale');
 assert.equal(classifyEditionFreshness({...base,status:{...b,projectionOutcome:'failure'}}).reader,'current');
});

// A successful seal intentionally contains only admitted rows. Its live
// shape is tested independently; it need not include a rejected candidate.
test('general: current committed sealed pool preserves admission bounds and content custody',()=>{
 const latest=JSON.parse(gitBytes('HEAD',folder+'manifest.json'));
 const latestBytes=gitBytes('HEAD',folder+latest.candidatePool.file);
 assert.equal('candidates-'+digest(latestBytes)+'.json',latest.candidatePool.file);
 const sealed=JSON.parse(latestBytes),integrity=latest.editionIntegrity;
 const policy=rankPolicy.editionIntegrity;
 assert.ok(Number.isFinite(integrity?.decisionAt)&&integrity.decisionAt>=latest.referenceMs);
 assert.equal(sealed.stories.length,latest.candidatePool.count);
 assert.equal(sealed.stories.length,integrity.metrics.eligible);
 assert.equal(integrity.metrics.available,integrity.metrics.eligible+integrity.metrics.excluded);
 const ids=new Set(sealed.stories.map(r=>r.id));
 assert.equal(ids.size,sealed.stories.length);
 assert.ok(latest.stories.every(r=>ids.has(r.id)));
 for(const row of sealed.stories){
  const e=row.eligibility;
  assert.ok(e&&Number.isFinite(e.basis)&&e.basis<=integrity.decisionAt);
  if(e.reason==='within-window'){
   assert.ok(integrity.decisionAt-e.basis<=policy.normalHours*3600000);
  }else{
   assert.equal(e.reason,'verified-material-update');
   assert.ok(e.receipt&&e.receipt.updateUrl===row.anchorUrl);
   assert.equal(e.basis,e.receipt.firstReportedAt);
   assert.ok(e.receipt.firstReportedAt<=e.receipt.observedAt&&e.receipt.observedAt<=integrity.decisionAt);
   assert.ok(integrity.decisionAt-e.basis<=policy.materialUpdateHours*3600000);
  }
 }
});
