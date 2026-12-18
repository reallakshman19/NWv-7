import test from 'node:test';
import assert from 'node:assert/strict';
import {projectOfficialIntakePreview as render} from '../scripts/news-intelligence/project-official-intake-preview.mjs';
const cutoff=Date.UTC(2026,11,18), captured=cutoff-10000;
const base={facilityId:'site:1',unitId:'unit:1',occurrenceDate:'2026-12-16',incidentType:'disruption'};
const seed=(id,scope=base)=>({...scope,incidentId:'seed:'+id,occurrenceKey:'key:'+id,officialOccurrenceId:'issuer.gov:'+id,verified:true,verifiedAt:captured,
 evidence:[{kind:'official',originId:'issuer.gov',copyId:'official:'+id,observedAt:captured,sourceUrl:'https://issuer.example/'+id},
 {kind:'reporting',originId:'press:2',copyId:'reporting:'+id,observedAt:captured,sourceVersion:'pinned-report-'+id}]});
const report=(id,parent,role='update')=>({...base,reportId:id,occurrenceKey:parent.occurrenceKey,officialOccurrenceId:parent.officialOccurrenceId,
 sourceVersion:'capture:'+id,observedAt:captured,asOfStatus:'verified',sourceUrl:'https://news.example/'+id,originId:'press:3',role,rank:1,detail:'do not use'});
const a=seed('first'),b=seed('second');
const x=report('one',a),y=report('two',a,'operator-statement'),z=report('three',b);

test('empty input never fabricates a private card or ranked fallback',()=>{
 const initial=render({referenceMs:cutoff});
 assert.equal(initial.cards.length,0);
 assert.equal(render({claims:[x],referenceMs:cutoff}).cards.length,0);
 assert.equal(render({authority:[a],referenceMs:cutoff}).cards.length,0);
});
test('independent same-issuer occurrence IDs stay separate and multiple reports preserve their roles',()=>{
 const r=render({authority:[a,b],claims:[x,y,z],referenceMs:cutoff});
 assert.deepEqual(r.cards.map(c=>c.officialOccurrenceId),[a.officialOccurrenceId,b.officialOccurrenceId]);
 assert.deepEqual(r.cards[0].attachments.map(c=>c.role),['update','operator-statement']);
 assert.deepEqual(r.cards[0].authorityEvidence.map(e=>e.originId),['issuer.gov','press:2']);
 assert.equal(r.cards[0].attachments[0].sourceUrl,x.sourceUrl);
 assert.equal(r.cards[0].attachments[0].sourceVersion,x.sourceVersion);
 assert.ok(r.cards.flatMap(c=>[c,...c.attachments]).every(c=>!('rank' in c)&&!('detail' in c)&&!c.authorityVote&&!c.mayBridge));
 assert.equal(r.rankedRowsChanged,false);assert.equal(r.published,false);
});
test('different service scope, contradictory authority and competing duplicate claims abstain',()=>{
 assert.equal(render({authority:[a],claims:[{...x,unitId:'wrong-service'}],referenceMs:cutoff}).cards.length,0);
 assert.equal(render({authority:[a,{...a,incidentId:'other'}],claims:[x],referenceMs:cutoff}).cards.length,0);
 assert.equal(render({authority:[a,b],claims:[x,{...z,reportId:x.reportId}],referenceMs:cutoff}).cards.length,0);
});
test('before capture, including a capture pair that straddles cutoff, there is no replay card',()=>{
 assert.equal(render({authority:[a],claims:[x],referenceMs:captured-1}).cards.length,0);
 const later={...a,evidence:[a.evidence[0],{...a.evidence[1],observedAt:cutoff+1}]};
 assert.equal(render({authority:[later],claims:[x],referenceMs:cutoff}).cards.length,0);
 assert.equal(render({authority:[a],claims:[x],referenceMs:captured}).cards.length,1);
});


test('generic exact authority does not qualify without the independent official proof pair',()=>{
 const generic={...a,evidence:a.evidence.map(e=>({...e,kind:'reporting'}))};
 const copied={...a,evidence:[{...a.evidence[0],copyId:a.evidence[1].copyId},a.evidence[1],
   {...a.evidence[1],originId:a.evidence[0].originId,copyId:'copy:third'}]};
 for(const authority of [[generic],[copied]]){
  const r=render({authority,claims:[x],referenceMs:cutoff});
  assert.equal(r.cards.length,0);assert.equal(r.counts.attachments,0);
  assert.equal(r.decisions[0].reason,'missing-independent-official-seed');
 }
});

test('a scoped verified official document is evidence, not an official occurrence identifier',()=>{
 const authority={...a,officialOccurrenceId:undefined,authorityBasis:'scoped-official-document',
  evidence:[{...a.evidence[0],documentId:'pib:123',sourceVersion:'pinned-bulletin'},a.evidence[1]]};
 const claim={...x,officialOccurrenceId:undefined};
 const r=render({authority:[authority],claims:[claim],referenceMs:cutoff});
 assert.equal(r.cards.length,1);
 assert.equal(r.cards[0].authorityEvidence[0].documentId,'pib:123');
 assert.ok(!('officialOccurrenceId' in r.cards[0]));
 for(const unsupported of [
  {...authority,authorityBasis:undefined},
  {...authority,evidence:[{...authority.evidence[0],documentId:undefined},a.evidence[1]]},
  {...authority,evidence:[authority.evidence[0],{...authority.evidence[0],documentId:'pib:456',copyId:'other-document'}]},
 ]) assert.equal(render({authority:[unsupported],claims:[claim],referenceMs:cutoff}).cards.length,0);
 assert.equal(render({authority:[authority],claims:[{...claim,unitId:'different'}],referenceMs:cutoff}).cards.length,0);
});
