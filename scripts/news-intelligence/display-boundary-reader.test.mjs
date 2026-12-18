import assert from 'node:assert/strict';
import test from 'node:test';
import {projectReviewedRankedPreview} from './reviewed-ranked-preview.mjs';
const cutoff=Date.parse('2026-12-18T00:00:00Z'),H=3600000,digest='a'.repeat(64);
const field={facilityId:'coal-mine:binfield:lamford',unitId:'no-3',occurrenceDate:'2026-12-16',incidentType:'explosion'};
function fixture(){
 const rows=[1,2,3,4].map(n=>({id:'r'+n,title:'Report '+n,detail:'detail-'+n,anchorUrl:'https://example.test/'+n,issueGroup:'g'+n}));
 rows[3].issueGroup=rows[0].issueGroup;
 const pinned={manifestSha256:digest,manifest:{referenceMs:cutoff,stories:rows.slice(0,3)},pool:{stories:rows}};
 const proof={version:1,projection:'display-boundary',manifestSha256:digest,observedReferenceMs:cutoff+H,materialUpdates:[],
  authority:[{...field,occurrenceKey:'evt',incidentId:'new-incident',verified:true,verifiedAt:cutoff+100,evidence:[
   {kind:'official',originId:'official',copyId:'one',sourceVersion:digest,observedAt:cutoff+20},
   {kind:'reporting',originId:'press',copyId:'two',sourceVersion:digest,observedAt:cutoff+40}]}],
  claims:rows.slice(0,2).map(row=>({...field,asOfStatus:'verified',occurrenceKey:'evt',role:'response',sourceVersion:digest,
   reportId:row.anchorUrl,observedAt:cutoff+200}))};
 return {pinned,proof,now:cutoff+2*H,limit:3,
  rankLedger:[{rankedAt:cutoff-70*H,rows:rows.slice(0,1)},{rankedAt:cutoff-3*H,rows:rows.slice(1)}]};
}
test('display projection keeps same-clock eligible ranks and the original older detail',()=>{
 const r=projectReviewedRankedPreview(fixture());
 assert.deepEqual(r.audit.cardIds,r.audit.sameClockLeadIds);
 assert.equal(r.audit.acceptedUpdates,0);assert.equal(r.manifest.candidatePool,undefined);
 const lead=r.manifest.stories[0];
 assert.equal(lead.id,'r2');assert.equal(lead.alternateBriefings.length,1);
 assert.equal(lead.alternateBriefings[0].id,'r1');assert.equal(lead.alternateBriefings[0].detail,'detail-1');
 assert.equal(lead.alternateBriefings[0].coverageRole,'incident-history');
 assert.equal(r.manifest.reviewedRankedPreview.projection,'display-boundary');
 assert.equal(r.manifest.reviewedRankedPreview.published,false);
});
test('cannot substitute a related sibling for a verified visible lead',()=>{
 const z=fixture();z.proof.claims[0].reportId=z.pinned.pool.stories[3].anchorUrl;
 assert.throws(()=>projectReviewedRankedPreview(z),/two verified published leads/u);
});
test('after ranking, a verified pair folds without promoting a newly vacated legacy sibling',()=>{
 const z=fixture();z.rankLedger[0].rankedAt=cutoff-9*H;
 const r=projectReviewedRankedPreview(z);
 assert.deepEqual(r.audit.sameClockLeadIds,['r1','r2','r3']);
 assert.deepEqual(r.audit.cardIds,['r1','r3']);
 assert.equal(r.manifest.stories[0].alternateBriefings[0].id,'r2');
});
test('display replay refuses material freshness updates and unknown preview modes',()=>{
 const z=fixture();z.proof.materialUpdates=[{}];
 assert.throws(()=>projectReviewedRankedPreview(z),/no freshness renewals/u);
 z.proof.materialUpdates=[];z.proof.projection='publish';
 assert.throws(()=>projectReviewedRankedPreview(z),/Unknown private projection method/u);
});

test('the earlier reviewed preview remains distinct from display-boundary replay',()=>{
 const z=fixture();delete z.proof.projection;
 const r=projectReviewedRankedPreview(z),lead=r.manifest.stories.find(x=>x.reviewedCoverage);
 assert.equal(r.manifest.reviewedRankedPreview.projection,undefined);
 assert.equal(lead.reviewedCoverage.clock,'prospective-review');
 assert.equal(lead.id,'r2');
 assert.equal(lead.alternateBriefings[0].id,'r1');
});

test('does not reuse an existing archived episode identifier',()=>{
 const z=fixture();z.pinned.pool.stories[2].episodeId='new-incident';
 assert.throws(()=>projectReviewedRankedPreview(z),/no fully witnessed briefing/u);
});
