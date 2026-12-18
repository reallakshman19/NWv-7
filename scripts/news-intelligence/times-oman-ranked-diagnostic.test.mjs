import test from 'node:test';
import assert from 'node:assert/strict';
import {replayProspectiveTimesLeads} from './times-oman-ranked-diagnostic.mjs';

const H=3_600_000,cut=Date.parse('2026-12-18T00:00:00Z'),ref=cut+H;
const date='2026-12-13', digest='c'.repeat(64);
const scope={facilityId:'coal-mine:binfield:lamford',unitId:'no-3',occurrenceDate:date,incidentType:'explosion'};
function fixture(){
 const rows=[1,2,3,4].map(i=>({id:'r'+i,title:'Report '+i,detail:'detail-'+i+'.json',anchorUrl:'https://timesofoman.com/article/'+i+'-fixture-report',issueGroup:'group'+i}));
 const manifest={referenceMs:cut,stories:rows.slice(0,3)};
 const captures=rows.slice(0,2).map(row=>({archivedUrl:row.anchorUrl,result:{status:'prospective-scope-corroborated',articleId:row.id.slice(1),
  historicalRevisionVerified:false,canAffectRanking:false,independentAuthorityVotes:0,pageSha256:digest,
  observedAt:new Date(ref).toISOString(),candidates:[scope]}}));
 return {now:ref,pinned:{manifest,pool:{stories:rows}},captures,
 authority:[{...scope,occurrenceKey:'event',incidentId:'verified-incident',verified:true,verifiedAt:cut+1000,
  evidence:[{kind:'official',originId:'origin-a',copyId:'copy-a',sourceVersion:digest,observedAt:cut+100},
   {kind:'reporting',originId:'origin-b',copyId:'copy-b',sourceVersion:digest,observedAt:cut+200}]}],
 rankLedger:[{rankedAt:cut-60*H,rows:[rows[0]]},{rankedAt:cut-10*H,rows:rows.slice(1)}]};
}
test('structural grouping folds one verified card and keeps the recovery detail',()=>{
 const r=replayProspectiveTimesLeads(fixture());
 assert.deepEqual(r.structuralOnly.topLevel,['r1','r3','r4']);
 assert.ok(r.structuralOnly.paths.some(x=>x.id==='r2'&&x.role==='alternate'&&x.detail==='detail-2.json'));
 assert.equal(r.sourcePoolPreserved,4);assert.equal(r.unaffectedPoolRows,2);
});
test('same-clock comparison attributes expiry to freshness, retains verified old lead as history',()=>{
 const r=replayProspectiveTimesLeads(fixture());
 assert.deepEqual(r.sameClockFreshnessOnly.topLevel,r.sameClockFreshnessAndGrouping.topLevel);
 assert.equal(r.targetClocks[0].reason,'no-verified-update');
 assert.ok(r.sameClockFreshnessAndGrouping.paths.some(x=>x.id==='r1'&&x.leadId==='r2'&&x.role==='alternate'));
 assert.ok(r.sameClockFreshnessAndGrouping.paths.some(x=>x.id==='r2'&&x.role==='lead'));
 assert.equal(r.approvedFreshnessRenewals,0);
});
test('one confirmed lead, wrong unit and unsupported extra anchor do not fold cards',()=>{
 for(const alter of [p=>{p.captures.pop();},p=>{p.captures[1].result.candidates=[{...scope,unitId:'no-4'}];},p=>{p.captures[1].result.articleId='9999';},
  p=>{p.pinned.pool.stories[1].rankAnchors=[{url:'https://unverified.test/report'}];}]){
  const p=fixture();alter(p);assert.equal(replayProspectiveTimesLeads(p).targetLeadIds.length,0);
 }
});
test('one authority origin and pre-cutoff or future evidence cannot merge two visible leads',()=>{
 for(const alter of [p=>{p.authority[0].evidence[1].originId='origin-a';},
  p=>{p.captures[1].result.observedAt=new Date(cut).toISOString();},
  p=>{p.captures[1].result.observedAt=new Date(ref+1).toISOString();}]){
  const p=fixture();alter(p);assert.equal(replayProspectiveTimesLeads(p).targetLeadIds.length,0);
 }
});
test('archive candidate objects are not changed by replay, fresh both sides can fold',()=>{
 const p=fixture();p.rankLedger[0].rankedAt=cut-2*H;
 const before=JSON.stringify(p.pinned.pool.stories);
 const r=replayProspectiveTimesLeads(p);
 assert.equal(JSON.stringify(p.pinned.pool.stories),before);
 assert.notDeepEqual(r.sameClockFreshnessOnly.topLevel,r.sameClockFreshnessAndGrouping.topLevel);
 assert.equal(r.published,false);
});

test('removing one verified lead does not resurrect its unverified legacy group sibling',()=>{
 const p=fixture(),rows=p.pinned.pool.stories;
 rows[3].issueGroup=rows[1].issueGroup;
 p.rankLedger[0].rankedAt=cut-2*H;
 const r=replayProspectiveTimesLeads(p);
 assert.ok(r.structuralOnly.topLevel.includes('r4'),'pool re-key promotes the old sibling');
 assert.ok(!r.displayBoundaryStructural.topLevel.includes('r4'),'display boundary does not promote that sibling');
 assert.ok(r.displayBoundarySameClock.paths.some(x=>x.id==='r2'&&x.role==='alternate'));
});
