import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {readScopedReferences,compareScopedReferences,sourceHeadlineText} from '../insight/src/cluster/scopedReferences.js';
import {rankedClauseAngles} from './insightRankedClauseAngles.js';
import {distinctRankedAngles} from './insightRankedSelection.js';
import {extractAttributedDevelopment} from './insightClaimTransitions.js';
import {ownSourceText} from './insightStoryContext.js';
import {classifyReportingKind} from './insightNewsFacets.js';
const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
const oracle=read('benchmarks/insight/ins-r01-source-labels.json');
const rows=new Map(oracle.editions.flatMap(file=>read(file).stories).map(row=>[row.id,{...row,excerpt:row.summary,kind:classifyReportingKind(row)}]));
const samples=read('audit/evidence/insight-angle-review-source-sample-20261211.json').records;
const sample=id=>{const row=samples.find(item=>item.id===id);return {...row,excerpt:row.summary,kind:classifyReportingKind(row)}};
const compare=(a,b)=>compareScopedReferences(readScopedReferences(rows.get(a)),readScopedReferences(rows.get(b)));
describe('Ranked Insight R20 — actual publication controls',()=>{
 it('F1 neutral relay attribution links same reported headline without editing source or dedup text',()=>{
  expect(compare('1034277a02246409','0742ec1accf9adee').direct.some(key=>key.startsWith('exact-headline:'))).toBe(true);
  expect(sourceHeadlineText(rows.get('1034277a02246409').title)).toContain('people say');
 });
 it('F2 related document disclosure does not assert identical court order',()=>{
  const pair=compare('91f5af970e547de0','0d7f543fe0da649a');
  expect(pair.thread.some(key=>key.startsWith('tribunal-document-disclosure:'))).toBe(true);
  expect(pair.direct).toEqual([]);
  expect(compare('91f5af970e547de0','9efe2c4593d40265').thread).toEqual([]);
 });
 it('F3 distinct source-local legislative response is not swallowed by headline',()=>{
  const row=sample('ffc6e9f2f9948a35'),angles=rankedClauseAngles(row,row.title);
  expect(angles.some(item=>item.label==='Political response to legislation')).toBe(true);
  expect(angles.length).toBeGreaterThanOrEqual(2);
  for(const item of angles)expect(ownSourceText(row,item.scope)).toBe(true);
 });
 it('F4 no unrelated source scope or repeated report may inflate angles',()=>{
  const row=sample('ffc6e9f2f9948a35'),other=sample('d1981696d863bbb9');
  expect(rankedClauseAngles(row,other.title)).toEqual([]);
  expect(distinctRankedAngles([row,row]).map(x=>x.evidence.label)).toEqual(distinctRankedAngles([row]).map(x=>x.evidence.label));
 });
 it('F5 distinct occurrence stages require a direct witness and correct temporal order',()=>{
  const before={...rows.get('5e7ba8c9aa31c2d5'),occurrenceAnchorId:'before'},after={...rows.get('9efe2c4593d40265'),occurrenceAnchorId:'after'};
  expect(extractAttributedDevelopment([before,after])).toBeNull();
  const witness={localId:before.id,peerId:after.id};
  if(before.publishedAt<after.publishedAt)expect(extractAttributedDevelopment([before,after],{witnesses:[witness]})?.kind).toBe('reported-state-transition');
  expect(extractAttributedDevelopment([before,{...after,publishedAt:before.publishedAt-1}],{witnesses:[witness]})).toBeNull();
 });
 it('G1 replay all 15 existing development controls without counting unchanged reports as changes',()=>{
  const observed=oracle.developmentCases.map(spec=>{
   const a=rows.get(spec.a),b=rows.get(spec.b);if(!a||!b)return {...spec,actual:'unobserved'};
   const actual=extractAttributedDevelopment([a,b])?.kind||null;
   return {...spec,actual};
  });
  expect(observed).toHaveLength(15);
  expect(observed.filter(row=>row.expected===null&&row.actual!==null&&row.actual!=='unobserved')).toEqual([]);
  console.info('[Insight R20 development controls]',JSON.stringify({cases:observed.length,correct:observed.filter(row=>row.expected===row.actual).length,positives:observed.filter(row=>row.expected!==null).length,unobserved:observed.filter(row=>row.actual==='unobserved').length,missed:observed.filter(row=>row.expected!==row.actual).map(row=>[row.a,row.b,row.expected,row.actual])}));
 });
 it('G2 retains actual source custody across the complete clause sample',()=>{
  for(const record of samples){const row={...record,excerpt:record.summary,kind:classifyReportingKind(record)};for(const angle of rankedClauseAngles(row,row.title))expect(ownSourceText(row,angle.scope)).toBe(true);}
 });
});
