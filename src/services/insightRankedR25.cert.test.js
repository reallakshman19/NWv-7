import {describe,it,expect} from 'vitest';
import fixture from '../../benchmarks/insight/r25-source-controls.json';
import {rankedClauseAngles} from './insightRankedClauseAngles.js';
import {rankedContextPassages,nestedRankedScope,rankedAngleFamily} from './insightRankedSourceScope.js';
import {distinctRankedAngles} from './insightRankedSelection.js';
import {classifyReportingKind} from './insightNewsFacets.js';
import {ownSourceText} from './insightStoryContext.js';
import {readScopedReferences,compareScopedReferences} from '../insight/src/cluster/scopedReferences.js';
const byId=new Map(fixture.records.map(row=>[row.id,{...row,excerpt:row.summary,kind:classifyReportingKind(row)}]));
const get=id=>byId.get(id);
const labels=row=>distinctRankedAngles([row]).map(item=>item.evidence.label);
describe('R25 real source-local editorial and association controls',()=>{
 it('F1 — collective action, disruption and actual stakeholder requests are distinct source clauses',()=>{
  const row=get('c87040b812f5baab'),angles=rankedClauseAngles(row,row.title);
  expect(angles.some(x=>x.label==='Proposed industrial action')).toBe(true);
  expect(angles.some(x=>x.label==='Expected service disruption')).toBe(true);
  expect(labels(row).length).toBeGreaterThanOrEqual(2);
 });
 it('F2 — genuine legal qualification is not misreported as admission of liability',()=>{
  const row=get('e235ec56d1b4ca1a'),context=rankedContextPassages(row);
  expect(context.length).toBeGreaterThan(0);
  const evidence=context.flatMap(text=>rankedClauseAngles(row,text));
  expect(evidence.some(item=>item.label==='Legal position and liability qualification'&&/not amount to an admission/i.test(item.scope))).toBe(true);
  for(const item of evidence)expect(ownSourceText(row,item.scope)).toBe(true);
 });
 it('F3 — explicitly named bilateral proposal may link stages, never merge them solely on topic',()=>{
  const a=readScopedReferences(get('8405e907d5241bcb')),b=readScopedReferences(get('0bf6504740dae503')),other=readScopedReferences(get('a981587fc5f2f4e2'));
  const related=compareScopedReferences(a,b);
  expect(related.thread.some(key=>key.startsWith('bilateral-holiday-truce:'))).toBe(true);
  expect(related.direct).toEqual([]);
  expect(compareScopedReferences(a,other).thread).toEqual([]);
 });
 it('F4 — health warning and preventive measures retain original evidence',()=>{
  const row=get('7ce4525fbdb93018'),angles=distinctRankedAngles([row]);
  expect(angles.some(item=>item.evidence.label==='Public health warning')).toBe(true);
  expect(angles.some(item=>item.evidence.label==='Public health prevention measures')).toBe(true);
  for(const item of angles)expect(ownSourceText(row,item.evidence.scope)).toBe(true);
 });
 it('F5 — neither a copied unrelated passage nor an enclosing repeat qualifies as another angle',()=>{
  const row=get('c87040b812f5baab'),other=get('7ce4525fbdb93018');
  expect(rankedClauseAngles(row,other.title)).toEqual([]);
  const parts=rankedClauseAngles(row,row.title);
  if(parts.length)expect(nestedRankedScope(parts[0].scope,row.title)).toBe(true);
  expect(distinctRankedAngles([row,row]).map(item=>rankedAngleFamily(item.evidence))).toEqual(distinctRankedAngles([row]).map(item=>rankedAngleFamily(item.evidence)));
 });
 it('G1 — all actual original clauses and labelled scopes retain source custody',()=>{
  for(const row of byId.values())for(const item of distinctRankedAngles([row]))expect(ownSourceText(row,item.evidence.scope)).toBe(true);
 });
 it('G2 — each selected semantic dimension is unique and no duplicate publisher report increases its count',()=>{
  const report=[];
  for(const row of byId.values()){
   const angles=distinctRankedAngles([row]),family=angles.map(item=>rankedAngleFamily(item.evidence));
   expect(new Set(family).size).toBe(family.length);
   expect(distinctRankedAngles([row,row,row]).map(item=>rankedAngleFamily(item.evidence))).toEqual(family);
   report.push({id:row.id,labels:angles.map(item=>item.evidence.label)});
  }
  console.info('[Insight R25 source controls]',JSON.stringify(report));
 });
});
