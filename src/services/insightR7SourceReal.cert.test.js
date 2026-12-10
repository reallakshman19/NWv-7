import fs from 'node:fs';
import {it,expect} from 'vitest';
import {reportedLegalDecisionStages,hasDistinctDecisionStage} from '../insight/src/cluster/sourceAssertion.js';
import {storyThreadBrief,sourceExcerpt,groupReportPerspectives,perspectiveHighlights} from './insightEditorialBrief.js';
const archive=JSON.parse(fs.readFileSync('benchmarks/insight/r7-frozen-source-cases.json','utf8'));
const rows=new Map(archive.records.map(row=>[row.id,row]));
it('protects compound and single legal stages without changing the source wording',()=>{
 const a=rows.get('4b7491b936852938'),b=rows.get('c61eae021602a19d'),mixed=rows.get('1efbd77cf8a7b95d'),same=rows.get('9dc5d39b46ef049e'),other=rows.get('58646d505d836b48');
 expect(reportedLegalDecisionStages(a)).toEqual(['restriction']);
 expect(reportedLegalDecisionStages(mixed)).toEqual(['permission','restriction']);
 expect(hasDistinctDecisionStage(a,b)).toBe(true);
 expect(hasDistinctDecisionStage(a,mixed)).toBe(true);
 expect(hasDistinctDecisionStage(b,same)).toBe(false);
 expect(hasDistinctDecisionStage(a,other)).toBe(false);
});
it('reads several explicit thread-linked real reports without passing the array index as evidence',()=>{
 const reports=["5e7ba8c9aa31c2d5","9efe2c4593d40265","88fa05d277134d7f","28363fc12fbc6d0a"].map(id=>({...rows.get(id),excerpt:rows.get(id).summary,hidden:false,threadReference:{relation:'thread',anchorReportId:'5e7ba8c9aa31c2d5'}}));
 const result=storyThreadBrief({lead:reports[0],reports});
 expect(result).toHaveLength(3);
 expect(result).toEqual(result.map(x=>sourceExcerpt(x.source)));
});
it('preserves every source observation of a matching contribution',()=>{
 const reports=["516b18510ce6b6aa","b13c84abb2432636","9c7c2c5611ecb588"].map(id=>({...rows.get(id),excerpt:rows.get(id).summary,hidden:false}));
 const highlights=groupReportPerspectives(reports).flatMap(perspectiveHighlights);
 expect(highlights.length).toBeGreaterThan(0);
 for(const item of highlights){
  expect(item.observations.map(x=>x.row.id)).toEqual(item.reportIds);
  expect(item.observations.every(x=>x.claim.span.includes(x.claim.scope))).toBe(true);
 }
});
