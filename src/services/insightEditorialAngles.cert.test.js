import {describe,it,expect} from 'vitest';
import {compositionFrame} from './insightEditorialComposition.js';
import archive from '../../audit/evidence/insight-angle-20261211.json';
import {classifyReportingKind} from './insightNewsFacets.js';
import {principalStoryAngleEvidence,readerAngleEvidence,editorialStoryAngles} from './insightOverviewIntelligence.js';
import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';
const row=id=>{const source=archive.cases.find(x=>x.id===id);if(!source)throw Error('Missing archived publication '+id);return {...source,excerpt:source.summary,kind:classifyReportingKind(source)};};
const angle=id=>{const lead=row(id);return principalStoryAngleEvidence({leadMatchesHeadline:true,lead,headline:publisherHeadlineBody(lead)});};
describe('Actual 2026-12-11 editorial-angle contrasts',()=>{
 it('C1 preserves prospective leadership reporting',()=>{const x=angle('f5d718c8eb806de1');expect(x.label).toBe('Prospective leadership transition');expect(x.modality).toBe('prospective');});
 it('C2 separates inauguration from parliamentary confidence vote',()=>{expect(angle('c1a38f5430d12195').label).toBe('Leadership inauguration');expect(angle('3813d1987a8fdeee').label).toBe('Parliamentary confidence vote');});
 it('C3 distinguishes coalition formation from commerce',()=>{expect(angle('4d9cc511036b3df5').label).toBe('Coalition formation');});
 it('C4 distinguishes diplomatic response and leadership profile',()=>{expect(angle('bf555d64a36dfab6').label).toBe('Diplomatic response');expect(angle('3be8779fa362ffdc').label).toBe('Leadership profile');});
 it('C5 distinguishes litigation, market outlook and enforcement',()=>{expect(angle('6919c4acd2b999f0').label).toBe('Disaster-related litigation');expect(angle('b3d96b561737320b')).toMatchObject({label:'Market outlook',modality:'prospective'});expect(angle('5e6bbc579ada261d').label).toBe('Law enforcement action');});
 it('G1 does not borrow a different article headline',()=>{const a=row('f5d718c8eb806de1'),b=row('c1a38f5430d12195');expect(readerAngleEvidence(a,b.title).label).toBe('Other reporting');expect(principalStoryAngleEvidence({leadMatchesHeadline:false,lead:a,headline:b.title}).basis).toBe('related');});
 it('G2 maintains source scope and distinct actual report IDs',()=>{const norm=s=>String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();const reports=archive.cases.map(x=>row(x.id));for(const source of reports){const x=angle(source.id);if(x.scope)expect(norm(source.title+' '+source.summary)).toContain(norm(x.scope));}
 const groups=editorialStoryAngles({lead:reports[0],reports});for(const group of groups)for(const {row:source,evidence} of group.rows){expect(reports.some(x=>x.id===source.id&&x.url===source.url)).toBe(true);expect(group.relation).toBe('related-coverage');expect(evidence.label).toBe(group.evidence.label);}
 });
});

// Actual edition records, frozen from blob bda327c540a100f63778f33552c55a310c9bed4e.
const compositionCases=[
  {
    "name": "C1 judicial review",
    "id": "4ab91ca31931c284",
    "title": "Indiana court orders review of wife's decade-old request to sell home after divorce",
    "format": null
  },
  {
    "name": "C2 question",
    "id": "6a25811fa3584167",
    "title": "Will India, US Sign Trade Deal During PM Modi's G20 Visit? What Marco Rubio Said",
    "format": null
  },
  {
    "name": "C3 comma subject",
    "id": "97855f6e19fef311",
    "title": "Proceedings relating to division of Bengal missing, CM urges Speaker to start probe",
    "format": null
  },
  {
    "name": "C4 action-local modality",
    "id": "57c02dfd0bd3eca2",
    "title": "Illinois appeals court cuts motorcyclist's $27.5m award by $10m, with new damages trial may follow",
    "format": "Outlook"
  },
  {
    "name": "C5 nominal exploitation",
    "id": "88d46dfe3d006937",
    "title": "Critical Windows vulnerability is under mass exploitation by a hacker free-for-all",
    "format": null
  }
];
describe('Compositional editorial falsifiers',()=>{
 it('keeps judicial review in justice',()=>expect(compositionFrame(compositionCases[0].title,null)?.label).toBe('Judicial decision'));
 it('does not convert a question into a completed action',()=>expect(compositionFrame(compositionCases[1].title,null)).toBeNull());
 it('binds the actual clause subject rather than an earlier clause',()=>expect(compositionFrame(compositionCases[2].title,null)?.roles.subject).toBe('CM'));
 it('does not transfer a later possible consequence to an already reported ruling',()=>expect(compositionFrame(compositionCases[3].title,'Outlook')).toMatchObject({modality:'reported',stage:'decision'}));
 it('does not invent a finite verb from a nominal action',()=>expect(compositionFrame(compositionCases[4].title,null)).toBeNull());
});

import realConstructions from '../../audit/evidence/insight-angle-construction-source-20261211.json';
const constructionSource=id=>{const r=realConstructions.records.find(row=>row.id===id);return {...r,excerpt:r.summary,kind:classifyReportingKind(r)};};
describe('Source-local nominal, interrogative and omitted-copula editorial constructions',()=>{
 for(const x of realConstructions.expectations)it(x.id+' — '+x.label,()=>{
  const lead=constructionSource(x.id);
  expect(principalStoryAngleEvidence({leadMatchesHeadline:true,lead,headline:publisherHeadlineBody(lead)})).toMatchObject({label:x.label,stage:x.stage,modality:x.modality});
 });
 for(const x of realConstructions.contrasts)it('does not conflate '+x.title,()=>{
  const lead=constructionSource(x.id);
  expect(principalStoryAngleEvidence({leadMatchesHeadline:true,lead,headline:publisherHeadlineBody(lead)}).label).not.toBe(x.excluded);
 });
});
