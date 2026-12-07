import {expect,it} from 'vitest';
import {createRowDelta,applyRowDelta} from './workerDelta.js';
import {createComparisonCache} from './incrementalComparisons.js';
import {buildTimelineEvents,timelineEventSteps} from './timeline/timelineEngine.js';
import {composeNewspaper,newspaperCompositionSteps} from './newspaper/newspaperEngine.js';
import {drainSteps} from './cooperativeProcessing.js';
import {normalizeAcquisition} from './homeSettings.js';
import {normalizeSelection} from '../../data/observability/scopeSelection.js';
import {readHomeState,writeHomeState} from './homeStorage.js';
const now=1700000000000;
const a={key:'a',title:'Airport runway reopens after heavy rain',eventId:'runway',publishedAt:now-1000};
const b={...a,key:'b',publishedAt:now-2000};
const c={...a,key:'c',publishedAt:now-3000};
it('sends changed rows only and reconciles removal, order, mutation',()=>{
 const store=new Map();let sent=new Map();
 const first=createRowDelta(sent,[a,b]);sent=first.next;expect(applyRowDelta(store,first.delta)).toEqual([a,b]);
 const updated={...b,title:'Different report'};
 const second=createRowDelta(sent,[updated,a,c]);sent=second.next;expect(second.delta.upserts).toEqual([updated,c]);expect(applyRowDelta(store,second.delta)).toEqual([updated,a,c]);
 const third=createRowDelta(sent,[a]);expect(third.delta.removed).toEqual(['b','c']);expect(applyRowDelta(store,third.delta)).toEqual([a]);
});
for(const [name,steps,cold] of [['timeline',timelineEventSteps,buildTimelineEvents],['newspaper',newspaperCompositionSteps,composeNewspaper]]){
 it(name+' reuses unchanged prefix memberships while preserving cold-run output',()=>{
  const cache=createComparisonCache();drainSteps(steps([a,b],{},now,cache));const before=cache.stats();
  expect(drainSteps(steps([a,b,c],{},now,cache))).toEqual(cold([a,b,c],{},now));
  expect(cache.stats().hits).toBe(before.hits);
  expect(drainSteps(steps([a,{...b,eventId:'different'},c],{},now,cache))).toEqual(cold([a,{...b,eventId:'different'},c],{},now));
 });
}
it('keeps mode-specific health dependencies and publisher exclusions independent',()=>{
 expect(normalizeSelection({dependencies:'home-timeline'}).dependencies).toEqual(['homeTimeline','weather','breaking']);
 expect(normalizeSelection({dependencies:'home-newspaper'}).dependencies).toEqual(['homeNewspaper','weather','breaking']);
 expect(normalizeAcquisition({excludedPublishers:['bbc','bbc','invalid label']}).excludedPublishers).toEqual(['bbc']);
 expect(normalizeAcquisition({}).excludedPublishers).toEqual([]);
});
it('retains mode state when both IndexedDB and local storage are unavailable',async()=>{
 const state={rows:[a],at:now};await writeHomeState('test-home-memory',state);expect(await readHomeState('test-home-memory')).toEqual(state);
});

