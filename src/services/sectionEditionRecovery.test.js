import {describe,it,expect} from 'vitest';
import fs from 'node:fs';
import {recoverSectionEdition} from './sectionEditionRecovery.js';
import {selectPrefetchedSectionItems} from '../adapters/sectionsSnapshotFetcher.js';
// Actual archived publication bytes; deliberately isolate one successful lane
// from a second real publication to exercise partial delivery, not a mock API.
const original=JSON.parse(fs.readFileSync('public/newsdata/sections_latest.json','utf8'));
const at=Number(original.fetchedAt);
const priorAt=at-3600000;
const prior={...original,fetchedAt:priorAt,runtimeDataSource:{effective:'github_static'},sectionPublication:Object.fromEntries(Object.keys(original.sections).map(k=>[k,{status:'fresh',fetchedAt:priorAt}]))};
const live={...original,sections:{world:original.sections.world},sectionPublication:{world:{status:'fresh',fetchedAt:at}},runtimeDataSource:{effective:'stateless_live'},provisional:true};
describe('partial recovery preserves producer epoch and lane coverage',()=>{
 it('recovers real World reports while retaining every other lane',()=>{
  const mixed=recoverSectionEdition(prior,live,at);
  expect(mixed.recoveredLanes).toEqual(['world']);expect(Object.keys(mixed.sections)).toEqual(Object.keys(prior.sections));expect(mixed.sections.india).toBe(prior.sections.india);
  expect(mixed.sectionPublication.india.fetchedAt).toBe(priorAt);expect(mixed.sectionPublication.world.fetchedAt).toBe(at);
 });
 it('never stamps failed or backfilled lanes as recovered',()=>expect(recoverSectionEdition(prior,{...live,sectionPublication:{world:{status:'unavailable',fetchedAt:at}}},at)).toBe(prior));
 it('keeps exact constituent epochs instead of inventing a composite hash',()=>{
  const mixed=recoverSectionEdition(prior,live,at);
  expect(mixed.contentHash).toBe('');expect(mixed.sectionOrigins.world.effective).toBe('stateless_live');expect(mixed.sectionOrigins.india.effective).toBe('github_static');
  expect(selectPrefetchedSectionItems(mixed,'world',5,at).summary.fetchedAt).toBe(at);
  expect(selectPrefetchedSectionItems(mixed,'india',5,at).summary.fetchedAt).toBe(priorAt);
 });
 it('does not regress a lane when an older edition arrives',()=>expect(recoverSectionEdition(live,{...prior,sections:{world:prior.sections.world}},at)).toBe(live));
 it('rejects a future lane clock',()=>expect(recoverSectionEdition(prior,{...live,sectionPublication:{world:{status:'fresh',fetchedAt:at+3600000}}},at)).toBe(prior));
});


describe('publisher acquisition coverage preserves successful clock',()=>{
 it('records failure without advancing last usable publisher clock',async()=>{
  const {livePublisherCoverage,mergePublisherCoverage}=await import('./livePublisherCoverage.js');
  const item=original.sections.world.find(row=>row.sourceGroup&&row.title);
  expect(item).toBeTruthy();
  const lane={laneId:'world:historical',sectionKey:'world',sourceGroup:item.sourceGroup,sourceName:item.source};
  const previous=livePublisherCoverage([lane],[{lane,disposition:'OK',items:[item]}],at);
  expect(previous[lane.laneId].acquiredAt).toBe(at);
  const failed=livePublisherCoverage([lane],[{lane,disposition:'HTTP_ERROR',items:[]}],at+60000);
  const merged=mergePublisherCoverage(previous,failed);
  expect(merged[lane.laneId]).toMatchObject({status:'HTTP_ERROR',acquiredAt:at,attemptedAt:at+60000});
  expect(mergePublisherCoverage(merged,previous)).toEqual(merged);
 });
});

// Historical real publisher rows with a deliberately unsuccessful live attempt.
it('keeps failure evidence even when no live section can replace the Git publication',async()=>{
 const {livePublisherCoverage}=await import('./livePublisherCoverage.js');
 const item=original.sections.world.find(row=>row.sourceGroup&&row.title);
 const lane={laneId:'world:historical',sectionKey:'world',sourceGroup:item.sourceGroup,sourceName:item.source};
 const coverage=livePublisherCoverage([lane],[{lane,disposition:'OK',items:[item]}],at);
 expect(coverage[lane.laneId].acquiredAt).toBe(at);
 const baseline={...original,runtimeDataSource:{effective:'github_static'},publisherCoverage:coverage};
 const failedAt=at+60000;
 const failed={...live,sectionPublication:{world:{status:'unavailable',fetchedAt:0}},publisherCoverage:livePublisherCoverage([lane],[{lane,disposition:'HTTP_ERROR',items:[]}],failedAt)};
 const result=recoverSectionEdition(baseline,failed,failedAt);
 expect(result.sections).toBe(baseline.sections);
 expect(result.fetchedAt).toBe(baseline.fetchedAt);
 expect(result.contentHash).toBe(baseline.contentHash);
 expect(result.runtimeDataSource).toBe(baseline.runtimeDataSource);
 expect(result.publisherCoverage[lane.laneId]).toMatchObject({status:'HTTP_ERROR',attemptedAt:failedAt,acquiredAt:at});
 expect(recoverSectionEdition(result,{...failed,publisherCoverage:coverage},failedAt).publisherCoverage).toEqual(result.publisherCoverage);
});
