import fs from 'node:fs';
import {it,expect} from 'vitest';
import {readSourceAssertion,compareAssertionEvidence,readEditorialEvidence} from '../insight/src/cluster/sourceAssertion.js';
import {buildEditorialBrief,buildAngleBriefing,groupReportPerspectives,perspectiveHighlights,compareReportedContributions,createEditorialViewProjection} from './insightEditorialBrief.js';
const rows=new Map(JSON.parse(fs.readFileSync('benchmarks/insight/r11-source-contributions.json','utf8')).records.map(r=>[r.id,r]));
const report=id=>({...rows.get(id),excerpt:rows.get(id).summary,publisher:rows.get(id).source,hidden:false,occurrenceAnchorId:'controlled'});
it('retains tax object scope and rejects physical blocking as formal rejection',()=>{
 const a=readSourceAssertion(rows.get('a3cf4ae91465b0c9')),b=readSourceAssertion(rows.get('d82a216ec38feeb0'));
 expect(compareAssertionEvidence(a,b).relation).toBe('same');
 for(const id of ['71ab709a718bff49','cc3306814a558be9'])expect(readSourceAssertion(rows.get(id))).toBeNull();
});
it('preserves initials and explicit coordinated source statement',()=>{
 const row=rows.get('e3122ba97a23481c'),claims=readEditorialEvidence(row).titleClaims;
 expect(claims.some(c=>c.scope.startsWith('K. Babu')&&c.label==='Attributed statement'&&c.scope.includes('lacks rationale'))).toBe(true);
 for(const c of claims)expect(row.title).toContain(c.scope);
});
it('does not parse a proper institution name as an action; retains fiscal intention',()=>{
 const fed=readEditorialEvidence(rows.get('b13c84abb2432636'));
 expect(fed.titleClaims.some(c=>c.actor.includes('us')&&c.actor.includes('fed'))).toBe(true);
 expect(fed.excerptClaims.some(c=>c.action==='open')).toBe(false);
 expect(readEditorialEvidence(rows.get('d82a216ec38feeb0')).excerptClaims.some(c=>c.action==='aims'&&c.modality==='prospective')).toBe(true);
});
it('retains contextual attributed candidates in Perspectives without claiming factual proof',()=>{
 const row=report('5c64ad3e35e7c851'),items=groupReportPerspectives([row]).flatMap(perspectiveHighlights);
 expect(items.some(x=>x.claim.field==='excerpt'&&x.claim.basis==='role-action')).toBe(true);
 for(const x of items)expect(x.claim.field==='title'?row.title:row.excerpt).toContain(x.claim.scope);
});
it('shares selected-view projections and invalidates when the event changes',()=>{
 const reports=['a3cf4ae91465b0c9','d82a216ec38feeb0'].map(report),event={lead:reports[0],reports},p=createEditorialViewProjection(event);
 expect(p.brief).toEqual(buildEditorialBrief(event));expect(p.angles).toEqual(buildAngleBriefing(event));
 expect(p.perspectives).toEqual(groupReportPerspectives(reports).map(g=>({...g,highlights:perspectiveHighlights(g)})));
 expect(p.differences).toEqual(compareReportedContributions(event));
 expect(p.brief).toBe(p.brief);expect(p.angles).toBe(p.angles);expect(p.perspectives).toBe(p.perspectives);expect(p.differences).toBe(p.differences);
 const fresh=createEditorialViewProjection({lead:reports[1],reports:[reports[1]]});expect(fresh.brief).not.toBe(p.brief);expect(fresh.brief.primary.source.id).toBe(reports[1].id);
});
