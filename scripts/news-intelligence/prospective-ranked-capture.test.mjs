import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {analyzeProspectiveRankedCapture,visibleRankAnchorUrls,captureProspectiveRankedEvidence,partitionProspectiveCaptureReports} from './prospective-ranked-capture.mjs';
import {classifySourceClocks} from './prospective-source-clocks.mjs';
import {versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';

const policy=JSON.parse(readFileSync(new URL('../../config/news_intelligence.json',import.meta.url))).mentionPolicy;
const cutoff=Date.parse('2026-12-17T00:00:00Z'), observedAt=cutoff+20_000;
const url=i=>`https://test.example/r/${i}`, span='An explosion occurred at Lamford No. 3 Colliery near Binfield on 16 December 2026.';
const digest='a'.repeat(64);
function setup(){
 const reports=[1,2,3].map(i=>({url:url(i),title:'Workers rescued following major mine explosion',summary:'Officials provided an update.',
  publishedAt:cutoff-50_000,firstObservedAt:cutoff-5000}));
 const rows=[1,2,3].map(i=>({id:String(i),issueGroup:'issue-'+i,title:'Example article '+i,anchorUrl:url(i),detail:'detail-'+i}));
 const source=r=>({url:r.url,reportKey:versionEvidenceKey(r),pageSha256:digest,observedAt:observedAt-1000,articlePublishedAt:r.publishedAt});
 const stamp='2026-12-17T05:29:10+05:30';
 const record=r=>({...source(r),precision:'dated-unit',spans:[span],versionClock:{
  ...source(r),capturedAt:observedAt-1000,provenance:'canonical-structured-article-clocks',firstPublished:stamp,lastModified:stamp}});
 const records=reports.slice(0,2).map(record);
 return {pinned:{manifest:{referenceMs:cutoff,stories:rows},pool:{stories:rows},manifestSha256:digest},reports,
  witnesses:{version:1,records},policy,authority:[{verified:true,verifiedAt:cutoff+1000,occurrenceKey:'event-key',
   incidentId:'parent-event',facilityId:'coal-mine:binfield:lamford',unitId:'no-3',occurrenceDate:'2026-12-16',incidentType:'explosion',
   evidence:[{kind:'official',originId:'one',copyId:'one',observedAt:cutoff+100},{kind:'reporting',originId:'other',copyId:'other',observedAt:cutoff+200}]}],
  rankLedger:[{rankedAt:cutoff,rows}],observedAt,limit:3};
}

test('two independent-version anchors can collapse only their two cards',()=>{
 const r=analyzeProspectiveRankedCapture(setup());
 assert.equal(r.attachments.length,2);assert.deepEqual(r.projectedCardIds,['1','3']);
 assert.equal(r.archivedBriefings,3);assert.equal(r.published,false);
 assert.ok(r.attachments.every(a=>a.authorityVote===false&&a.mayBridge===false));
});

test('one bound anchor and an unresolved sibling do not trigger a ranked replay',()=>{
 const p=setup();p.witnesses.records.pop();
 const r=analyzeProspectiveRankedCapture(p);
 assert.equal(r.attachments.length,1);assert.equal(r.rankingReplayed,false);
 assert.deepEqual(r.projectedCardIds,['1','2','3']);
});

test('unwitnessed alternate rank anchor prevents folding that visible briefing',()=>{
 const p=setup();
 p.pinned.pool.stories=p.pinned.pool.stories.map(row=>row.id==='2'?{...row,rankAnchors:[{url:url(4)}]}:row);
 const r=analyzeProspectiveRankedCapture(p);
 assert.equal(r.attachments.length,2);assert.equal(r.rankingReplayed,false);
 assert.ok(r.decisions.some(d=>d.url===url(4)&&d.reason==='no-archived-version'));
});

test('mismatched capture hash and historical or duplicate clock cannot promote evidence',()=>{
 for(const corrupt of [
  w=>{w.records[1].versionClock.pageSha256='b'.repeat(64);},
  w=>{w.records[1].observedAt=cutoff;w.records[1].versionClock.capturedAt=cutoff;},
  w=>{w.records.push(w.records[1]);},
 ]){
  const p=setup();corrupt(p.witnesses);
  assert.equal(analyzeProspectiveRankedCapture(p).attachments.length,1);
 }
});

test('wrong unit, wrong date, wrong site, no locality and denial do not attach',()=>{
 for(const text of [
  span.replace('No. 3','No. 8'),span.replace('16 December','15 December'),span.replace('Lamford','Ashfield'),
  span.replace(' near Binfield',''),span.replace('An explosion occurred','No explosion occurred'),
 ]){
  const p=setup();p.witnesses.records[1].spans=[text];
  assert.equal(analyzeProspectiveRankedCapture(p).attachments.length,1,text);
 }
});

test('same-origin and before-cutoff authority cannot seed ranked claims',()=>{
 for(const corrupt of [
  a=>{a.evidence[1].originId=a.evidence[0].originId;},a=>{a.evidence[1].observedAt=cutoff;},
 ]){
  const p=setup();corrupt(p.authority[0]);
  assert.equal(analyzeProspectiveRankedCapture(p).attachments.length,0);
 }
});

test('visible lead capture comes before alternates and never exceeds 40 reports',async()=>{
 const p=setup();
 p.reports.push(...Array.from({length:50},(_,i)=>({...p.reports[0],url:url(i+4)})));
 p.pinned.manifest.stories=[{...p.pinned.manifest.stories[0],alternateBriefings:p.reports.slice(3).map(r=>({anchorUrl:r.url}))},
  ...p.pinned.manifest.stories.slice(1)];
 assert.deepEqual(visibleRankAnchorUrls(p.pinned.manifest.stories).slice(0,4),[url(1),url(2),url(3),url(4)]);
 const result=await captureProspectiveRankedEvidence({...p,allowedHosts:['test.example'],now:()=>observedAt,
  capture:async request=>{assert.equal(request.reports.length,40);return p.witnesses;}});
 assert.equal(result.captureCandidates,40);assert.equal(result.requestedAnchors,53);
});

test('past weekday requires agreement between publication and revision calendars',()=>{
 const p=setup();
 const span='An explosion occurred at Lamford No. 3 Colliery near Binfield on Wednesday.';
 p.witnesses.records[1]={...p.witnesses.records[1],precision:'facility-only',spans:[span]};
 const r=analyzeProspectiveRankedCapture(p);
 assert.equal(r.attachments.length,2);
 assert.equal(r.decisions[1].dateBasis,'source-local-weekday-corroborated');
 p.witnesses.records[1].spans=[span.replace('on Wednesday','and the crew arrived on Wednesday')];
 assert.equal(analyzeProspectiveRankedCapture(p).attachments.length,1);
});

test('a feed update clock binds separately from original publication',()=>{
 const p=setup(),record=p.witnesses.records[1];
 record.versionClock.firstPublished='2026-12-15T10:15:00+05:30';
 record.articlePublishedAt=Date.parse(record.versionClock.firstPublished);
 const r=analyzeProspectiveRankedCapture(p);
 assert.equal(r.attachments.length,2);
 assert.equal(r.decisions[1].clockBasis,'archive-clock-matches-publisher-revision');
 record.precision='facility-only';record.spans=[span.replace('16 December 2026','Wednesday')];
 assert.equal(analyzeProspectiveRankedCapture(p).attachments.length,1);
});

test('a matching publication clock never excuses a subsequent liveblog revision',()=>{
 const p=setup(),r=p.reports[0];
 const q=classifySourceClocks({report:r,firstPublished:'2026-12-17T05:29:10+05:30',
  lastModified:'2026-12-17T05:29:59+05:30',capturedAt:observedAt});
 assert.equal(q.reason,'publisher-revision-after-first-archived-observation');
 assert.equal(q.bound,false);
});

test('two verified alternates do not activate the rank gate',()=>{
 const p=setup();
 const rows=p.pinned.pool.stories;
 p.pinned.manifest.stories=[{...rows[2],alternateBriefings:rows.slice(0,2)}];
 const r=analyzeProspectiveRankedCapture(p);
 assert.equal(r.verifiedAlternateAnchors,2);
 assert.equal(r.visibleLeadCoverage[0].fullyWitnessed,false);
 assert.equal(r.rankingReplayed,false);
});


test('publisher families stay in one bounded capture worker',()=>{
 const reports=['www.example.test','example.test','other.test','third.test','fourth.test']
  .map((host,i)=>({url:`https://${host}/article/${i}`}));
 const chunks=partitionProspectiveCaptureReports(reports);
 assert.equal(chunks.length,3);
 assert.ok(chunks.some(chunk=>chunk.includes(reports[0])&&chunk.includes(reports[1])));
 assert.deepEqual(chunks.flat().map(r=>r.url).sort(),reports.map(r=>r.url).sort());
});
