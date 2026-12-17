import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareIncidentReports as compare,sourceScopedFacts as scope} from './multi-fact-incident-audit.mjs';
const policy={nonPlaceWords:[]};
const referenceMs=Date.parse('2026-12-16T00:00:00Z');
const valid={publishedAt:referenceMs-60000,firstObservedAt:referenceMs-1000,originVerified:true};
const event='An explosion occurred at Glenview No. 3 Colliery on 13 December 2026.';
const left={...valid,url:'https://first.example/event',originId:'official:regional-authority',statements:[event]};
const right={...valid,url:'https://second.example/event',originId:'publisher:independent',statements:[event]};
const compareAgainst=(r,also={})=>compare({...left,...also},{...right,...r},{referenceMs,policy});
const facts=s=>scope({url:left.url,statements:[s]},policy);
test('matches the exact facility, unit, mechanism and explicit event date',()=>{
 assert.equal(compareAgainst({}).status,'independent-matching-incident-facts');
});
test('operator possessive is not part of facility identity',()=>{
 const s="An explosion took place at Eastern Region Mining Limited's Glenview No. 3 Colliery on 13 December 2026.";
 assert.equal(facts(s).scopes[0].method,'operator-possessive');
 assert.equal(compareAgainst({statements:[s]}).status,'independent-matching-incident-facts');
});
test('local anaphor binds a dated response to the named physical incident',()=>{
 const s="The review considered relief at the Glenview No. 3 Colliery of Eastern Region Mining Limited (ERM), following the explosion at the colliery on 13 December 2026.";
 assert.equal(facts(s).scopes[0].method,'same-clause-reference');
 assert.equal(compareAgainst({statements:[s]}).status,'independent-matching-incident-facts');
});
test('do not bridge a similar noun to a different named event',()=>{
 const s="The review considered relief at the Glenview No. 3 Colliery, following the explosion at Oakridge No. 3 Colliery on 13 December 2026.";
 assert.equal(compareAgainst({statements:[s]}).status,'incompatible-physical-facts');
});
test('same facility but another day cannot match',()=>assert.equal(compareAgainst({statements:[event.replace('13 December','14 December')]}).status,'incompatible-physical-facts'));
test('same facility and day but different unit cannot match',()=>assert.equal(compareAgainst({statements:[event.replace('No. 3','No. 2')]}).status,'incompatible-physical-facts'));
test('same facility unit and day but different failure mechanism cannot match',()=>assert.equal(compareAgainst({statements:[event.replace('An explosion','A collapse')]}).status,'incompatible-physical-facts'));
test('different dates in one report prevent both routes',()=>{
 assert.equal(compareAgainst({statements:[event,event.replace('13 December','14 December')]}).status,'conflicting-scope');
});
test('date on a later inquiry or report is not incident date',()=>{
 const s="An explosion occurred at Glenview No. 3 Colliery; investigators reported on 13 December 2026.";
 assert.equal(compareAgainst({statements:[s]}).status,'facility-only-or-undated');
});
test('hypotheses, simulations, and denied incidents are not evidence',()=>{
 for(const s of [event.replace('An explosion','No explosion'),event.replace('An explosion','A simulated explosion'),event+' A mock drill was conducted.'])
  assert.notEqual(compareAgainst({statements:[s]}).status,'independent-matching-incident-facts');
});
test('retrospective date and date inferred from publish clock do not qualify',()=>{
 for(const s of [event.replace('13 December 2026','Sunday'),event.replace('An explosion','The previous disaster, an explosion')])
  assert.notEqual(compareAgainst({statements:[s]}).status,'independent-matching-incident-facts');
});
test('verified same origin counts once, unknown origin does not count',()=>{
 assert.equal(compareAgainst({originId:left.originId}).status,'common-facts-same-origin');
 assert.equal(compareAgainst({originVerified:false}).status,'common-facts-unverified-origin');
});
test('edition cannot use newly observed, future-published or same report evidence',()=>{
 assert.equal(compareAgainst({firstObservedAt:referenceMs+1}).status,'evidence-out-of-time');
 assert.equal(compareAgainst({publishedAt:referenceMs+1}).status,'evidence-out-of-time');
 assert.equal(compareAgainst({url:left.url}).status,'same-or-unverified-report');
});
test('source role changes do not imply another physical incident',()=>{
 const s="Officials continued relief following the blast at Glenview No. 3 Colliery on 13 December 2026.";
 assert.equal(compareAgainst({statements:[s]}).status,'independent-matching-incident-facts');
});
test('title and locality-only wording never supply absent source-local proof',()=>{
 assert.equal(compareAgainst({title:event,statements:[]}).status,'missing-source-local-facts');
 assert.equal(compareAgainst({title:event,statements:['Regional workers affected by industrial incident.']}).status,'missing-source-local-facts');
});
