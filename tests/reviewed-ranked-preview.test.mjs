import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {projectReviewedRankedPreview as run} from '../scripts/news-intelligence/reviewed-ranked-preview.mjs';
const h=3600000, base=Date.UTC(2026,11,18), observation=base+2*h, hash='a'.repeat(64), version='b'.repeat(64);
const scope={facilityId:'facility:known',unitId:'unit:one',occurrenceDate:'2026-12-13',incidentType:'explosion'};
const eventId='event:known', occurrenceKey='key:known';
const row=id=>({id,anchorUrl:'https://source.example/'+id,title:id,detail:'detail-'+createHash('sha256').update(id).digest('hex')+'.json',memberUrls:['https://source.example/'+id],rankAnchors:[{url:'https://source.example/'+id}]});
const [old,next,context,unresolved]=['old','next','context','unresolved'].map(row);
const claims=[old,next,context].map(({anchorUrl})=>({...scope,occurrenceKey,reportId:anchorUrl,role:'reviewed',sourceVersion:version,asOfStatus:'verified',observedAt:base+h}));
const authority=[{...scope,occurrenceKey,incidentId:eventId,verified:true,verifiedAt:base+h,
 evidence:[{kind:'official',originId:'issuer',copyId:'official',sourceVersion:version,observedAt:base+h},{kind:'reporting',originId:'reporter',copyId:'reporting',sourceVersion:hash,observedAt:base+h}]}];
const proof={version:1,manifestSha256:hash,observedReferenceMs:observation,authority,claims,materialUpdates:[
 {eventId,anchorUrl:old.anchorUrl,updateUrl:next.anchorUrl,firstReportedAt:base-3*h,observedAt:base+h,evidenceVersions:[version]}]};
const pinned={manifestSha256:hash,manifest:{referenceMs:base,rankedAt:base,stories:[old,next],candidatePool:{count:4}},pool:{stories:[old,next,context,unresolved]}};
const rankLedger=[{rankedAt:base-60*h,rows:[old,context]},{rankedAt:base-4*h,rows:[next,unresolved]}];
const project=(o={})=>run({proof,pinned,rankLedger,now:observation,limit:10,...o});

test('only the current ranked briefing takes a slot; expired verified history stays selectable',()=>{
 const original=JSON.stringify(pinned),r=project();
 assert.deepEqual(r.manifest.stories.map(s=>s.id),['next','unresolved']);
 assert.deepEqual(r.manifest.stories[0].alternateBriefings.map(s=>s.id),['old','context']);
 assert.ok(r.manifest.stories[0].alternateBriefings.every(s=>s.coverageRole==='incident-history'));
 assert.deepEqual(r.manifest.stories[0].reviewedCoverage,{briefings:3,clock:'prospective-review'});
 assert.ok(!r.manifest.stories[1].episodeId);
 assert.equal(r.manifest.candidatePool,undefined);
 assert.equal(r.audit.acceptedUpdates,1);
 assert.equal(r.audit.decisions.find(d=>d.anchorUrl===old.anchorUrl).selectedUrl,next.anchorUrl);
 assert.equal(r.audit.published,false);
 assert.equal(JSON.stringify(pinned),original);
});
test('proof for an old reader, backdated evidence and future observation all fail closed',()=>{
 assert.throws(()=>project({proof:{...proof,manifestSha256:'c'.repeat(64)}}),/bound/);
 assert.throws(()=>project({proof:{...proof,claims:claims.map(c=>({...c,observedAt:base}))}}),/prospective/);
 assert.throws(()=>project({now:base}),/bound/);
});
test('a mismatching original rank anchor cannot join or gain renewal',()=>{
 const fork={...old,rankAnchors:[...old.rankAnchors,{url:'https://other.example/unknown'}]};
 const r=project({pinned:{...pinned,pool:{stories:[fork,next,context,unresolved]}}});
 assert.deepEqual(r.manifest.stories[0].alternateBriefings.map(s=>s.id),['context']);
 assert.equal(r.audit.acceptedUpdates,0);
});
test('a renewal receipt naming another event or uncited version is not accepted',()=>{
 const r=project({proof:{...proof,materialUpdates:[{...proof.materialUpdates[0],eventId:'other'}, {...proof.materialUpdates[0],evidenceVersions:['c'.repeat(64)]}]}});
 assert.equal(r.audit.acceptedUpdates,0);
});
