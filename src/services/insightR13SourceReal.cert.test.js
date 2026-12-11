import fs from 'node:fs';
import {it,expect} from 'vitest';
import {readEditorialEvidence,readSourceAssertion} from '../insight/src/cluster/sourceAssertion.js';
import {editorialEvidenceFor} from './insightEditorialBrief.js';
const fixture=JSON.parse(fs.readFileSync('benchmarks/insight/r13-clause-scope.json','utf8'));
const byId=new Map(fixture.records.map(r=>[r.id,r]));
it('keeps completed actions separate from later prospective context',()=>{
 for(const [id,action] of fixture.completed){
  const row=byId.get(id),claim=readEditorialEvidence(row).excerptClaims.find(c=>c.action===action);
  expect(claim?.modality).toBe('publisher assertion');expect(row.summary).toContain(claim.scope);expect(claim.span).toContain(claim.scope);
 }
 expect(readEditorialEvidence(byId.get('5aea6163a21e120c')).excerptClaims.some(c=>c.action==='seeks'&&c.modality==='prospective')).toBe(true);
 expect(readEditorialEvidence(byId.get('516b18510ce6b6aa')).excerptClaims.some(c=>c.action==='to lower')).toBe(false);
});
it('distinguishes actual planned attendance from declared position and embedded purposes',()=>{
 expect(readSourceAssertion(byId.get('7bd69c8bba0852b9'))?.state).toBe('planned-attend');
 expect(readSourceAssertion(byId.get('28363fc12fbc6d0a'))?.state).toBe('declared-not-attend');
 for(const id of fixture.attendanceNeg)expect(readSourceAssertion(byId.get(id))?.action).not.toBe('attendance-decision');
});
it('rejects stale prepared evidence on actual observed source revisions',()=>{
 const {revisions}=JSON.parse(fs.readFileSync('benchmarks/insight/r8-r10-source-observations.json','utf8'));
 for(const {before,after} of revisions){
  const old=editorialEvidenceFor(before);
  expect(editorialEvidenceFor({...before,editorialEvidence:old})).toBe(old);
  const current=editorialEvidenceFor({...after,editorialEvidence:old});
  expect(current).toEqual(readEditorialEvidence(after));
  if(before.title!==after.title||before.summary!==after.summary)expect(current).not.toBe(old);
 }
});
