import {describe,it,expect} from 'vitest';
import fixture from '../../benchmarks/insight/r05-decision-source-controls.json';
import succession from '../../benchmarks/insight/r03-succession-source-controls.json';
import {buildHistoricalSourceIndex,reconcileHistoricalSources,fitHistoricalSources} from './insightHistoricalSourceIndex.js';
import {semanticStoryWitness} from './insightSemanticStory.js';
import {projectHistoricalReport} from './insightRankedWitnesses.js';
import {extractAttributedDevelopment} from './insightClaimTransitions.js';
import {encodeInsightRegistry,decodeInsightRegistry} from './insightRegistryWire.js';
import {newsUrl} from './newsStoryIdentity.js';
const get=id=>[...fixture.records,...succession.records].find(r=>r.id===id);
const a=get('91f5af970e547de0'),b=get('4bd4a6ac52b90340'),other=get('5e7ba8c9aa31c2d5');
const before=get('f5d718c8eb806de1'),after=get('f4cbe82d73e49020');
const now=Number(succession.clock),clock=Number(fixture.clock);
const observation=source=>({source,observedAt:source.publishedAt+1});
const registry=(items,stamp=clock)=>({version:1,historyHours:120,observedAt:stamp,records:[],active:[],indexedSources:items});
describe('R06 original-source archive independent of parent identity',()=>{
 it('F1 retrieves original earlier source with no parent or prior rank membership',()=>{
  const result=buildHistoricalSourceIndex(registry([observation(b)]),clock,120).query(a);
  expect(result.matches.map(x=>newsUrl(x.source))).toEqual([newsUrl(b)]);
 });
 it('F2 unrelated source and current duplicates cannot contribute',()=>{
  const index=buildHistoricalSourceIndex(registry([observation(b),observation(other)]),clock,120);
  expect(index.query(a,[b]).matches).toEqual([]);expect(index.query(a).matches.every(x=>newsUrl(x.source)!==newsUrl(other))).toBe(true);
 });
 it('F3 future, current-edition-only, withdrawn and expired observations are excluded',()=>{
  const rows=[{source:b,observedAt:clock},{source:other,observedAt:clock+1},{source:{...b,status:'withdrawn'},observedAt:b.publishedAt+1}];
  expect(buildHistoricalSourceIndex(registry(rows),clock,120).query(a).matches).toEqual([]);
  expect(buildHistoricalSourceIndex(registry([observation(b)]),clock+121*3600000,120).query(a).matches).toEqual([]);
 });
 it('F4 distinct source clocks and original wording survive projection and support actual succession development',()=>{
  const item=observation(before),index=buildHistoricalSourceIndex(registry([item],now),now,120);
  expect(index.query(after).matches.length).toBe(1);
  const row=projectHistoricalReport(before,'source:'+before.id,item.observedAt);
  expect(row.title).toBe(before.title);expect(row.publishedAt).toBe(before.publishedAt);
  expect(extractAttributedDevelopment([row,after])?.kind).toBe('reported-leadership-transition');
 });
 it('F5 publisher withdrawal removes old source and replay cannot reintroduce it from the independent archive',()=>{
  expect(reconcileHistoricalSources([observation(b)],[],clock,120,new Set([newsUrl(b)]))).toEqual([]);
 });
 it('F6 superseded source wording cannot resurrect an older scoped claim through parent fallback',()=>{
  const replacement={...other,url:b.url,publishedAt:b.publishedAt};
  const prior=[observation(b)];
  const current=reconcileHistoricalSources(prior,[{source:replacement,observedAt:clock}],clock,120);
  const legacy={...registry(current),records:[{id:'old',source:b,observedAt:b.publishedAt+1}]};
  expect(buildHistoricalSourceIndex(legacy,clock,120).query(a).matches).toEqual([]);
 });
 it('G1 repeated edition observation does not inflate original-source custody',()=>{
  const items=reconcileHistoricalSources([observation(b)],[{source:b,observedAt:clock}],clock,120);
  expect(items).toHaveLength(1);expect(items[0].observedAt).toBe(b.publishedAt+1);
 });
 it('G2 archive wire roundtrip and byte budget preserve exact source',()=>{
  const items=[observation(b)],fit=fitHistoricalSources(items,[],clock);
  expect(fit).toEqual(items);expect(decodeInsightRegistry(JSON.parse(JSON.stringify(encodeInsightRegistry(registry(fit)))))).toEqual(registry(fit));
 });
});
