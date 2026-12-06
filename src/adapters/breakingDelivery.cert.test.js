import {describe,it,expect} from 'vitest';
import {breakingDelivery,selectFreshBreakingItems} from './breakingSnapshotFetcher.js';
const now=1780000000000;
const snapshot=(scan,breaking=[])=>({schemaVersion:1,fetchedAt:now,scan,breaking});
describe('breaking delivery liveness',()=>{
 it('distinguishes successful empty, failed and overdue',()=>{
  expect(breakingDelivery(snapshot({status:'success',lastSuccessfulAt:now}),now).state).toBe('healthy-empty');
  expect(breakingDelivery(snapshot({status:'failed',lastSuccessfulAt:now-1000}),now).state).toBe('failed');
  expect(breakingDelivery(snapshot({status:'success',lastSuccessfulAt:now-4*3600000}),now).state).toBe('expired');
  expect(breakingDelivery(null,now).state).toBe('unavailable');
 });
 it('does not invent publication timestamps',()=>{
  expect(selectFreshBreakingItems(snapshot({},[{id:'unknown'},{id:'future',publishedAt:now+1}]),now)).toEqual([]);
 });
});
