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


import {createHomeScheduler,enabledHomeModes} from './homeExecution.js';
import {createSharedFeedRequests} from '../../services/proxyManager.js';
it('keeps on-demand isolated and enables all parallel modes without a readiness dependency',()=>{
 expect(enabledHomeModes('timeline','on-demand',['classic','newspaper'])).toEqual(['timeline']);
 expect(enabledHomeModes('timeline','parallel',[])).toEqual(['classic','timeline','newspaper']);
 expect(enabledHomeModes('newspaper','adaptive',['timeline'])).toEqual(['timeline','newspaper']);
});
it('admits foreground while an adaptive background job is busy and promotes queued work',async()=>{
 const scheduler=createHomeScheduler(),started=[];let release;
 const first=scheduler.schedule({mode:'timeline',foreground:false,run:()=>{started.push('timeline');return new Promise(r=>release=r);}});
 const second=scheduler.schedule({mode:'newspaper',foreground:false,run:()=>{started.push('newspaper');return 'paper';}});
 await Promise.resolve();expect(started).toEqual(['timeline']);
 scheduler.setPriority('newspaper',true,'adaptive');expect(await second).toBe('paper');
 expect(started).toEqual(['timeline','newspaper']);release('timeline');expect(await first).toBe('timeline');
});
it('shares compatible transport and cancels only the departing consumer',async()=>{
 const broker=createSharedFeedRequests(),a=new AbortController(),b=new AbortController();let finish,physical,starts=0;
 const start=signal=>{physical=signal;starts++;return new Promise(r=>finish=r);};
 const first=broker.acquire('same',start,{signal:a.signal});
 const second=broker.acquire('same',start,{signal:b.signal});
 await Promise.resolve();a.abort();await expect(first).rejects.toMatchObject({name:'AbortError'});
 expect(physical.aborted).toBe(false);expect(starts).toBe(1);finish(['report']);expect(await second).toEqual(['report']);
});
it('does not share incompatible transport keys and releases the last cancelled subscriber',async()=>{
 const broker=createSharedFeedRequests(),a=new AbortController(),b=new AbortController();const signals=[];
 const start=signal=>{signals.push(signal);return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));};
 const first=broker.acquire('published',start,{signal:a.signal}),second=broker.acquire('live',start,{signal:b.signal});
 await Promise.resolve();expect(signals).toHaveLength(2);a.abort();await expect(first).rejects.toMatchObject({name:'AbortError'});expect(signals[0].aborted).toBe(true);expect(signals[1].aborted).toBe(false);b.abort();await expect(second).rejects.toMatchObject({name:'AbortError'});
});

import {createFeedTransportQueue,feedTransportCapacity} from '../../services/proxyManager.js';
it('bounds physical feed concurrency, prioritizes foreground and eventually serves old background requests',async()=>{
 let stamp=0;const queue=createFeedTransportQueue({capacity:()=>1,clock:()=>stamp}),started=[];let release;
 const first=queue.schedule(()=>{started.push('active');return new Promise(r=>release=r);});
 const background=queue.schedule(()=>{started.push('background');return 'b';},{priority:()=>0});
 const foreground=queue.schedule(()=>{started.push('foreground');return 'f';});
 await Promise.resolve();expect(started).toEqual(['active']);
 release();await first;await foreground;await background;
 expect(started).toEqual(['active','foreground','background']);
 expect(feedTransportCapacity({hardwareConcurrency:2})).toBe(3);
 expect(feedTransportCapacity({hardwareConcurrency:12})).toBe(6);
 let releaseOld,markStarted;const hasStarted=new Promise(r=>markStarted=r);
 const held=queue.schedule(()=>new Promise(r=>{releaseOld=r;markStarted();}));
 await hasStarted;
 const old=queue.schedule(()=>{started.push('old');return 'old';},{priority:()=>0});
 stamp+=13000;const later=queue.schedule(()=>{started.push('later');return 'later';});
 releaseOld();await held;await later;await old;
 expect(started.slice(-2)).toEqual(['old','later']);
});
it('constrained parallel background processing cannot consume a second background slot',async()=>{
 const scheduler=createHomeScheduler({constrained:()=>true}),started=[];let release;
 const first=scheduler.schedule({mode:'timeline',foreground:false,policy:'parallel',run:()=>{started.push('t');return new Promise(r=>release=r);}});
 const second=scheduler.schedule({mode:'newspaper',foreground:false,policy:'parallel',run:()=>{started.push('n');return 'n';}});
 await Promise.resolve();expect(started).toEqual(['t']);release();await first;await second;expect(started).toEqual(['t','n']);
});

it('reconciles the entire mode transition before admitting queued work',async()=>{
 const scheduler=createHomeScheduler({constrained:()=>true}),started=[];let release;
 const first=scheduler.schedule({mode:'classic',foreground:false,run:()=>new Promise(r=>release=r)});
 const timeline=scheduler.schedule({mode:'home-timeline',foreground:false,run:()=>{started.push('timeline');return 'timeline';}});
 const newspaper=scheduler.schedule({mode:'home-newspaper',foreground:false,run:()=>{started.push('newspaper');return 'newspaper';}});
 await Promise.resolve();
 scheduler.setPriorities({classic:{foreground:false,policy:'adaptive'},'home-timeline':{foreground:false,policy:'adaptive'},'home-newspaper':{foreground:true,policy:'adaptive'}});
 expect(await newspaper).toBe('newspaper');expect(started).toEqual(['newspaper']);
 release();await first;await timeline;expect(started).toEqual(['newspaper','timeline']);
});
