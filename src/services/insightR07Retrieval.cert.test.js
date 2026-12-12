import {describe,it,expect} from 'vitest';
import fixture from '../../benchmarks/insight/r03-succession-source-controls.json';
import {historicalRetrievalFeatures,retrievalStrength} from './insightHistoricalRetrievalFeatures.js';
import {buildHistoricalSourceIndex,reconcileHistoricalSources,fitHistoricalSources} from './insightHistoricalSourceIndex.js';
import {semanticStoryWitness,rankedStorySource} from './insightSemanticStory.js';
import {compactRankObservation,storyRankHistory} from './insightRankHistory.js';
import {encodeInsightRegistry,decodeInsightRegistry} from './insightRegistryWire.js';
import {newsUrl} from './newsStoryIdentity.js';
const get=id=>fixture.records.find(r=>r.id===id);
const anchor=get('f4cbe82d73e49020'),before=get('f5d718c8eb806de1'),unrelated=get('e65aea59ae383442'),profile=get('8328e7a2347b436b');
const now=Number(fixture.clock),observe=source=>({source,observedAt:source.publishedAt+1});
const registry=items=>({version:1,historyHours:120,observedAt:now,records:[],active:[],indexedSources:items});
describe('R07 retrieval versus admission using immutable real reports',()=>{
 it('F1 retrieves earlier original source independent of parent and rank',()=>{
  const index=buildHistoricalSourceIndex(registry([observe(before)]),now,120);
  expect(index.query(anchor).matches.map(x=>newsUrl(x.source))).toEqual([newsUrl(before)]);
 });
 it('F2 name or topic overlap retrieves but never proves judicial story identity',()=>{
  const a=historicalRetrievalFeatures(anchor),b=historicalRetrievalFeatures(unrelated);
  expect(retrievalStrength(a,b).eligible).toBe(true);
  const index=buildHistoricalSourceIndex(registry([observe(unrelated)]),now,120);
  expect(index.query(anchor).retrieved).toBeGreaterThan(0);expect(index.query(anchor).matches).toEqual([]);
 });
 it('F3 profile does not become a separate occurrence just through name similarity',()=>{
  expect(semanticStoryWitness(anchor,profile,now,120)).toBe(false);
 });
 it('F4 previous report does not synthesize a previous rank',()=>{
  const current=compactRankObservation({version:1,preferenceFingerprint:'source-control',rankingPolicyVersion:'source-control',rankedAt:now,rows:[{rank:1,story:anchor}]});
  const history=storyRankHistory(current,[],[newsUrl(anchor),newsUrl(before)],120,{anchor});
  expect(history.daysRanked).toBe(1);expect(history.days.slice(1).every(x=>x.state==='unknown')).toBe(true);
 });
 it('F5 withdrawal, future and current-only evidence remain excluded',()=>{
  const items=reconcileHistoricalSources([observe(before)],[],now,120,new Set([newsUrl(before)]));
  expect(items).toEqual([]);
  expect(buildHistoricalSourceIndex(registry([{source:before,observedAt:now}]),now,120).query(anchor).matches).toEqual([]);
 });
 it('G1 original source text remains intact; broad rank source custody is not admission',()=>{
  expect(rankedStorySource(unrelated).title).toBe(unrelated.title);
  const original=JSON.stringify(fixture.records);for(const row of fixture.records)historicalRetrievalFeatures(row);expect(JSON.stringify(fixture.records)).toBe(original);
 });
 it('F6 dictionary wire preserves exact Unicode, quotes and repeated source strings',()=>{
  const original=registry(fixture.records.map(observe));
  const packed=encodeInsightRegistry(original);expect(decodeInsightRegistry(JSON.parse(JSON.stringify(packed)))).toEqual(original);
 });
 it('G2 byte-budget fit retains original source objects without invented observations',()=>{
  const items=[observe(before),observe(unrelated)],fit=fitHistoricalSources(items,[],now);
  expect(fit).toHaveLength(2);for(const item of fit)expect(items).toContain(item);
 });
});
