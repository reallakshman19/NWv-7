import {describe,it,expect} from 'vitest';
import fixture from '../../benchmarks/insight/r05-decision-source-controls.json';
import {readDocumentOrderScope} from '../insight/src/cluster/documentOrderScope.js';
import {readScopedReferences,compareScopedReferences} from '../insight/src/cluster/scopedReferences.js';
import {semanticStoryWitness,rankedStorySource} from './insightSemanticStory.js';
import {historicalRankedWitnesses} from './insightRankedWitnesses.js';
import {newsUrl} from './newsStoryIdentity.js';
import {isInsightHistoricalReport} from './insightRetention.js';
const get=id=>fixture.records.find(r=>r.id===id);
const a=get('91f5af970e547de0'),b=get('4bd4a6ac52b90340'),c=get('0d7f543fe0da649a'),other=get('5e7ba8c9aa31c2d5');
const now=Number(fixture.clock);
const row=r=>({...r,occurrenceAnchorId:r.id,hidden:false,excerpt:r.summary,publisher:r.source});
describe('R05 original disclosure and historical evidence',()=>{
 it('F1 — original order headlines and beneficiary-specific grant share a thread, not proven order identity',()=>{
  expect(readDocumentOrderScope(a)).toBeTruthy();
  expect(readDocumentOrderScope(b)).toBe(readDocumentOrderScope(a));
  expect(readDocumentOrderScope(c)).toBe(readDocumentOrderScope(a));
  const pair=compareScopedReferences(readScopedReferences(a),readScopedReferences(b));
  expect(pair.thread).toContain(readDocumentOrderScope(a));expect(pair.direct).toEqual([]);
 });
 it('F2 — unrelated corporate filing and market news do not establish the order scope',()=>{
  expect(readDocumentOrderScope(other)).toBeNull();
  expect(semanticStoryWitness(a,other,now,120)).toBe(false);
 });
 it('F3 — matching source remains tied to original ranked source text and clock',()=>{
  const source=rankedStorySource(a);expect(source.url).toBe(newsUrl(a));expect(source.title).toBe(a.title);expect(source.publishedAt).toBe(a.publishedAt);
 });
 it('F4 — archived evidence must be witnessed by the current source, never just a registry link',()=>{
  const event={lead:row(a),continuity:{id:a.id,historyHours:120,linked:[{id:b.id,source:b,observedAt:now},{id:other.id,source:other,observedAt:now}]}};
  const found=historicalRankedWitnesses(event,row(a),now,[row(a)],120);
  expect(found.some(r=>newsUrl(r)===newsUrl(b))).toBe(true);expect(found.some(r=>newsUrl(r)===newsUrl(other))).toBe(false);
 });
 it('F5 — old or future publication cannot be admitted by scoped matching',()=>{
  expect(isInsightHistoricalReport(b,b.publishedAt-1,120)).toBe(false);
  expect(semanticStoryWitness(a,b,now+120*3600000+1,120)).toBe(false);
 });
 it('G1 — repeated reports cannot multiply archived contribution URLs',()=>{
  const event={lead:row(a),continuity:{id:a.id,historyHours:120,linked:[{id:b.id,source:b,observedAt:now,sourceObservations:[{source:b,observedAt:now}]}]}};
  const found=historicalRankedWitnesses(event,row(a),now,[row(a)],120);
  expect(found.filter(r=>newsUrl(r)===newsUrl(b))).toHaveLength(1);
 });
 it('G2 — source inputs remain immutable under scoped comparison',()=>{
  const original=JSON.stringify(fixture.records);for(const r of fixture.records)readScopedReferences(r);expect(JSON.stringify(fixture.records)).toBe(original);
 });
});
