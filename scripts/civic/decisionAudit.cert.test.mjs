import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {createCivicDecisionAudit} from './decisionAudit.mjs';
import {occurrences} from './core.mjs';
describe('Civic decision evidence',()=>{
 it('records actual rejection branches without changing output',()=>{
  const city={id:'muscat',name:'Muscat',aliases:['Muscat'],corridors:[],timezone:'Asia/Muscat'};const reasons=[];
  assert.deepEqual(occurrences({title:'Road closure',url:'https://example.com/news'},city,Date.now(),[],r=>reasons.push(r)),[]);
  assert.deepEqual(reasons,['outside_city_scope']);
 });
 it('bounds public digest rows and counts omitted detail',()=>{
  const a=createCivicDecisionAudit(1);a.add('join',{title:'public notice',url:'https://example.com'},'RECOGNIZED','document_accepted');a.add('join',{title:'next'},'REJECTED','missing_title_or_url');
  const s=a.snapshot();assert.equal(s.total,2);assert.equal(s.captured,1);assert.match(s.rows[0].recordDigest,/^[a-f0-9]{64}$/);assert.equal(Object.hasOwn(s.rows[0],'url'),false);
 });
});
