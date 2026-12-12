import {describe,it,expect} from 'vitest';
import fixture from '../../benchmarks/insight/r18-immutable-source-excerpts.json';
import succession from '../../benchmarks/insight/r03-succession-source-controls.json';
import {readScopedReferences,compareScopedReferences} from '../insight/src/cluster/scopedReferences.js';
import {semanticStoryWitness} from './insightSemanticStory.js';
import {extractAttributedDevelopment} from './insightClaimTransitions.js';
import {encodeInsightRegistry,decodeInsightRegistry} from './insightRegistryWire.js';
import {fitInsightRegistryPublication} from './insightRegistryPublication.js';
import {ownSourceText} from './insightStoryContext.js';
import {newsUrl} from './newsStoryIdentity.js';
const get=id=>[...fixture.records,...succession.records].find(r=>r.id===id);
const a=get('1386b60f7b7a0972'),b=get('813c103a104905f4'),c=get('a6b00f15de8ca05e'),unrelated=get('89b0b856aded243f');
const refs=(x,y)=>compareScopedReferences(readScopedReferences(x),readScopedReferences(y));
const before=get('f5d718c8eb806de1'),after=get('f4cbe82d73e49020');
const now=Math.max(...[a,b,c,unrelated,before,after].map(r=>r.publishedAt));
describe('R04 original source and publication continuity',()=>{
 it('F1 — same named animal, site and explicit search day supports forest presence; support action remains a thread',()=>{
  expect(refs(a,b).direct.some(key=>key.includes('forest-presence'))).toBe(true);
  expect(refs(a,c).thread.some(key=>key.startsWith('wildlife-search-site-species:'))).toBe(true);
  expect(refs(a,c).direct).toEqual([]);
  expect(semanticStoryWitness(a,b,now,120)).toBe(true);
 });
 it('F2 — original unrelated report cannot enter scoped wildlife history',()=>{
  expect(semanticStoryWitness(a,unrelated,now,120)).toBe(false);
  expect(refs(a,unrelated).thread).toEqual([]);
 });
 it('F3 — earlier prospective and later reported succession is an attributed development, not a second angle',()=>{
  const transition=extractAttributedDevelopment([before,after]);
  expect(transition?.kind).toBe('reported-leadership-transition');
  expect(ownSourceText(before,transition.before.excerpt)).toBe(true);
  expect(ownSourceText(after,transition.after.excerpt)).toBe(true);
  expect(extractAttributedDevelopment([after,after])).toBeNull();
 });
 it('F4 — date expiry and prospective report cannot borrow future evidence',()=>{
  expect(semanticStoryWitness(before,after,after.publishedAt-1,120)).toBe(false);
  expect(semanticStoryWitness(before,after,now+120*3600000+1,120)).toBe(false);
 });
 it('F5 — original source records survive wire roundtrip and missing links are not revived',()=>{
  const records=fixture.records.map(r=>({id:r.id,source:r,observedAt:r.publishedAt,linked:[],linkEvidence:[],predecessors:[]}));
  const registry={version:1,historyHours:120,observedAt:now,records,active:records.map(r=>[r.id,r.id])};
  const decoded=decodeInsightRegistry(JSON.parse(JSON.stringify(encodeInsightRegistry(registry))));
  expect(decoded).toEqual(registry);
  const snapshot={stories:fixture.records},rankHistory=[{rows:[{rank:1,url:newsUrl(a)}]}];
  const full=fitInsightRegistryPublication(snapshot,registry,rankHistory);
  const nativeSize=new TextEncoder().encode(JSON.stringify({...snapshot,publishedRankHistory:rankHistory})).length;
  const budget=Math.floor((full.bytes+nativeSize)/2);
  const fitted=fitInsightRegistryPublication(snapshot,registry,rankHistory,budget);
  expect(fitted.bytes).toBeLessThanOrEqual(budget);expect(fitted.recordCount).toBeGreaterThan(0);
  expect(fitted.rankedRetained).toBe(1);expect(JSON.parse(fitted.output).stories).toEqual(fixture.records);
 });
 it('G1 — scope extraction does not change original source titles or clocks',()=>{
  for(const row of fixture.records){const original=JSON.stringify(row);readScopedReferences(row);expect(JSON.stringify(row)).toBe(original);}
 });
 it('G2 — malformed dictionary is nonfatal; native source remains untouched',()=>{
  const malformed={version:1,encoding:'registry-dictionary-v1',keys:['__proto__'],strings:[],data:{'0':true}};
  expect(decodeInsightRegistry(malformed)).toBeNull();
  expect(fixture.records.every(row=>newsUrl(row)&&row.publishedAt>0)).toBe(true);
 });
});
