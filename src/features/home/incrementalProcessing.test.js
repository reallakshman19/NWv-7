import {expect,it,vi} from 'vitest';
import {createComparisonCache} from './incrementalComparisons.js';
import {drainSteps,runCooperatively} from './cooperativeProcessing.js';
import {timelineEventSteps,buildTimelineEvents} from './timeline/timelineEngine.js';
import {newspaperCompositionSteps,composeNewspaper} from './newspaper/newspaperEngine.js';
import {createProcessingSession} from './processingSession.js';
import {normalizeAcquisition} from './homeSettings.js';
import {editionSlot} from './newspaper/editionArchive.js';
const now=1700000000000;
const a={key:'a',title:'Airport runway reopens after heavy rain',eventId:'airport',publishedAt:now-2000,link:'https://example.com/a'};
const b={...a,key:'b',publishedAt:now-1000,link:'https://example.com/b'};
const c={...a,key:'c',publishedAt:now-500,link:'https://example.com/c'};
for(const [name,steps,cold] of [['timeline',timelineEventSteps,buildTimelineEvents],['paper',newspaperCompositionSteps,composeNewspaper]]){
  it(name+' reuses comparisons with cold-run parity after insertion, mutation, expiry and policy change',()=>{
    const cache=createComparisonCache();
    drainSteps(steps([a,b],{},now,cache));const before=cache.stats();
    expect(drainSteps(steps([a,b,c],{},now,cache))).toEqual(cold([a,b,c],{},now));
    expect(cache.stats().hits).toBeGreaterThan(before.hits);
    const changed={...b,eventId:'other'};
    for(const [rows,prefs,clock] of [[[a,changed,c],{},now],[[changed,c],{},now],[[a,b,c],{similarity:.99},now],[[a,b,c],{},now+169*3600000]]){
      expect(drainSteps(steps(rows,prefs,clock,cache))).toEqual(cold(rows,prefs,clock));
    }
  });
}
it('reuses a worker until session disposal',async()=>{
  const worker={terminate:vi.fn(),postMessage:vi.fn(input=>{if(!input.cancel)queueMicrotask(()=>worker.onmessage({data:{id:input.id,value:[]}}));})};
  const make=vi.fn(()=>worker),session=createProcessingSession(make,timelineEventSteps);
  await session.run({id:1,rows:[],preferences:{},now});
  await session.run({id:2,rows:[],preferences:{},now});
  expect(make).toHaveBeenCalledTimes(1);expect(worker.terminate).not.toHaveBeenCalled();
  session.dispose();expect(worker.terminate).toHaveBeenCalledTimes(1);
});
it('keeps separate acquisition choices and morning/evening slots',()=>{
  expect(normalizeAcquisition({sections:['tn','world','world'],providerMode:'live',refreshMinutes:2})).toEqual({sections:['world'],providerMode:'live',refreshMinutes:2,excludedPublishers:[]});
  expect(normalizeAcquisition({sections:[]}).sections).toEqual([]);
  expect(editionSlot(new Date(2026,11,7,9).getTime(),'twice-daily')).toContain('Morning');
  expect(editionSlot(new Date(2026,11,7,18).getTime(),'twice-daily')).toContain('Evening');
});

it('cancels queued iterator work and does not execute it after cancellation',async()=>{
 const controller=new AbortController(),queued=[],step=vi.fn(()=>({done:false})),close=vi.fn();
 const task=runCooperatively({next:step,return:close},{signal:controller.signal,schedule:fn=>queued.push(fn)});
 controller.abort();await expect(task).rejects.toMatchObject({name:'AbortError'});
 queued.forEach(fn=>fn());expect(step).not.toHaveBeenCalled();expect(close).toHaveBeenCalledTimes(1);
});
it('advisory callback failure cannot strand production worker-denial recovery',async()=>{
 const session=createProcessingSession(()=>{throw Error('worker denied');},timelineEventSteps);
 const result=await session.run({id:1,rows:[a,b],preferences:{},now},{onFallback:()=>{throw Error('diagnostic failure');}});
 expect(result.value).toEqual(buildTimelineEvents([a,b],{},now));session.dispose();
});


it('recreates a worker and resends full rows after a between-request failure',async()=>{
  const workers=[];
  const make=()=>{
    const w={terminate:vi.fn(),postMessage:vi.fn(input=>{if(!input.cancel)queueMicrotask(()=>w.onmessage({data:{id:input.id,value:[]}}));})};
    workers.push(w);return w;
  };
  const session=createProcessingSession(make,timelineEventSteps);
  await session.run({id:1,rows:[a,b],preferences:{},now});
  workers[0].onerror(new Error('worker failed after result'));
  expect(workers[0].terminate).toHaveBeenCalledTimes(1);
  await session.run({id:2,rows:[a,b],preferences:{},now});
  expect(workers).toHaveLength(2);
  expect(workers[1].postMessage.mock.calls[0][0].delta.upserts).toEqual([a,b]);
  session.dispose();
});
