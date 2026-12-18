import assert from 'node:assert/strict';
import test from 'node:test';
import {deriveFreshnessEvidence} from '../scripts/news-intelligence/insight-freshness-evidence.mjs';
const h=3600000, referenceMs=Date.UTC(2026,11,17,16), policy={nonPlaceWords:[]};
const impacted='an explosion at Pinegate No. 3 Colliery on 13 December 2026.';
const url=id=>'https://paper-'+id+'.example/report';
const r=(id,age,summary)=>({url:url(id),sourceGroup:id,summary,publishedAt:referenceMs-age*h,firstObservedAt:referenceMs-age*h+1000});
const original=r('anchor',72,'An explosion occurred at Pinegate No. 3 Colliery on 13 December 2026.');
const before=r('before',32,'Officials suspended operations after '+impacted);
const after=r('after',8,'Officials restored power after '+impacted);
const reports=[original,before,after];
const make=(a=after,b=before)=>({anchorUrl:original.url,memberUrls:[original.url,b.url,a.url],
 knowledgeState:{differences:[{kind:'reported-knowledge-difference',fields:['state'],scope:'facility-utilities',
  before:{url:b.url,reportedAt:b.publishedAt,key:'power-down',text:b.summary},
  after:{url:a.url,reportedAt:a.publishedAt,key:'power-up',text:a.summary}}]}});
const registryFor=rs=>({active:[{id:'incident-a',anchorUrls:rs.map(r=>r.url),verifiedAnchorUrls:rs.map(r=>r.url)}]});
const run=(changes={})=>deriveFreshnessEvidence({details:[make()],reports,registry:registryFor(reports),policy,referenceMs,...changes});
test('authorizes independently witnessed completed change on an exact dated incident',()=>{
 assert.deepEqual(run().verifiedUpdates,[{anchorUrl:original.url,updateUrl:after.url,eventId:'incident-a',
  firstReportedAt:after.publishedAt,observedAt:after.firstObservedAt}]);
});
test('abstains on missing or ambiguous verified incident authority',()=>{
 assert.equal(run({registry:{active:[]}}).verifiedUpdates.length,0);
 const duplicates=registryFor(reports);duplicates.active.push({...duplicates.active[0],id:'incident-b'});
 assert.equal(run({registry:duplicates}).verifiedUpdates.length,0);
});
test('never borrows source wording from a changed/versionless report',()=>{
 const mutated={...after,summary:'Operations update with no direct witness.'};
 assert.equal(run({reports:[original,before,mutated]}).verifiedUpdates.length,0);
 const late={...after,firstObservedAt:referenceMs+1};
 assert.equal(run({reports:[original,before,late]}).verifiedUpdates.length,0);
});
test('different unit, different date, hypotheticals and reactions do not renew',()=>{
 for(const bad of [
  'Officials restored power after an explosion at Pinegate No. 2 Colliery on 13 December 2026.',
  'Officials restored power after an explosion at Pinegate No. 3 Colliery on 14 December 2026.',
  'Officials denied someone restored power after '+impacted,
  'Analysts welcomed the response after '+impacted
 ]){
  const a={...after,summary:bad};
  assert.equal(run({details:[make(a)],reports:[original,before,a]}).verifiedUpdates.length,0,bad);
 }
});
test('republication of identical witnessed transition retains earliest observed report time',()=>{
 const stale={...after,url:url('first'),sourceGroup:'first',publishedAt:referenceMs-25*h,firstObservedAt:referenceMs-25*h+1000};
 const withStale=[...reports,stale];
 assert.equal(run({details:[make(after),make(stale)],reports:withStale,registry:registryFor(withStale)}).verifiedUpdates.length,0);
});

test('same fully scoped transition cannot renew after a registry serial changes',()=>{
 const first=run();assert.equal(first.verifiedUpdates.length,1);
 const later={...after,url:url('copylater'),sourceGroup:'different',publishedAt:referenceMs+26*h,firstObservedAt:referenceMs+26*h+1000};
 const second=deriveFreshnessEvidence({details:[make(later)],reports:[original,before,later],
  registry:{active:[{id:'new-registry-serial',anchorUrls:[original.url,before.url,later.url],verifiedAnchorUrls:[original.url,before.url,later.url]}]},policy,
  referenceMs:referenceMs+30*h,priorMaterialEvents:first.materialEvents});
 assert.equal(second.verifiedUpdates.length,0);
 assert.equal(second.materialEvents[0].firstReportedAt,after.publishedAt);
});
test('different exact occurrence date preserves independent transition key',()=>{
 const initial=run(),different=b=>({...b,summary:b.summary.replace('13 December','14 December')});
 const b=different(before),a=different(after),o=different(original);
 const second=run({details:[make(a,b)],reports:[o,b,a],priorMaterialEvents:initial.materialEvents});
 assert.equal(second.verifiedUpdates.length,1);
 assert.equal(second.materialEvents.length,2);
});
