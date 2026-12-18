import test from 'node:test';
import assert from 'node:assert/strict';
import {projectExactIncidentAttachments as project} from '../src/services/newsIntelligence/exactIncidentAttachment.mjs';
const H=3600000,cutoff=1800000000000,verifiedAt=cutoff-96*H;
const scope={facilityId:'f:42',unitId:'u:11',occurrenceDate:'2027-01-01',incidentType:'phenomenon:k'};
const w1={kind:'official',originId:'origin:a',copyId:'document:1',observedAt:verifiedAt};
const w2={kind:'reporting',originId:'origin:b',copyId:'report:2',observedAt:verifiedAt-H};
const authority={...scope,occurrenceKey:'claim-key:3',incidentId:'authority:e3',verified:true,officialOccurrenceId:'reference:8',verifiedAt,evidence:[w1,w2]};
const claim={...scope,occurrenceKey:authority.occurrenceKey,officialOccurrenceId:authority.officialOccurrenceId,reportId:'late:13',
 role:'rescue-response',sourceVersion:'version:bb',asOfStatus:'verified',observedAt:cutoff};
const run=(claims=[claim],authorities=[authority],referenceMs=cutoff)=>project({claims,authority:authorities,referenceMs});
const nothing=(claim,authorities)=>assert.equal(run([claim],authorities).attachments.length,0);

test('controlled exact source-scoped continuation attaches after 96h without borrowing authority or changing role',()=>{
 const before=structuredClone({claim,authority});
 const r=run();
 assert.deepEqual(r.attachments,[{kind:'exact-occurrence-attachment',reportId:claim.reportId,incidentId:authority.incidentId,
  occurrenceKey:claim.occurrenceKey,role:claim.role,sourceVersion:claim.sourceVersion,observedAt:cutoff,authorityVote:false,mayBridge:false}]);
 assert.deepEqual({claim,authority},before);
 assert.equal(run([claim],r.attachments).attachments.length,0);
});
test('known unit, date, facility and type contradictions veto even with a matching official identifier',()=>{
 for(const [field,value] of Object.entries({unitId:'u:15',occurrenceDate:'2027-01-02',facilityId:'f:1',incidentType:'phenomenon:x'}))
  nothing({...claim,[field]:value});
 nothing({...claim,occurrenceDate:'2027-02-29'});
 nothing({...claim,officialOccurrenceId:'reference:other'});
 nothing({...claim,unitId:null});
});
test('unknown or ambiguous keys and competing official/authority IDs abstain',()=>{
 nothing({...claim,occurrenceKey:'foreign:2'});
 nothing(claim,[authority,{...authority,incidentId:'competing:4'}]);
 nothing(claim,[authority,{...authority,occurrenceKey:'other-key:4'}]);
 nothing(claim,[authority,{...authority,incidentId:'competing:4',occurrenceKey:'other-key:4'}]);
 assert.equal(run([claim,{...claim,occurrenceKey:'foreign:2'}]).attachments.length,0);
});
test('copied coverage, identical origins and two official sources cannot independently seed an attachment',()=>{
 for(const evidence of [[w1],[w1,{...w2,copyId:w1.copyId}],[w1,{...w2,originId:w1.originId}],
  [w1,{...w2,kind:'official'}],[w1,{...w2,copyId:undefined}],[w1,{...w2,observedAt:verifiedAt+1}]])
  nothing(claim,[{...authority,evidence}]);
 assert.equal(run([claim],[{...authority,evidence:[{...w1,kind:'reporting'},w2]}]).attachments.length,1);
});
test('only claims and a frozen seed verifiable at the exact report cutoff qualify',()=>{
 nothing({...claim,observedAt:cutoff+1});
 nothing({...claim,sourceVersion:''});
 nothing({...claim,asOfStatus:'unverified'});
 nothing(claim,[{...authority,verifiedAt:cutoff+1}]);
 nothing(claim,[{...authority,verifiedAt:undefined}]);
 assert.equal(run([claim,{...claim,observedAt:cutoff+1,occurrenceKey:'other'}]).attachments.length,1);
});

