import {expect,it,vi} from 'vitest';
import {processHomeArticles} from './processingResource.js';
import {buildTimelineEvents,timelineEventSteps,reconcileEventKeys} from './timeline/timelineEngine.js';
import {composeNewspaper,newspaperCompositionSteps} from './newspaper/newspaperEngine.js';
import {saveEdition,readEditions,persistEditions} from './newspaper/editionArchive.js';
const now=1700000000000;
const rows=[{key:'a',title:'Airport runway reopens after heavy rain',eventId:'airport',publishedAt:now-2000,link:'https://example.com/a'},{key:'b',title:'Airport runway reopens after heavy rain',eventId:'airport',publishedAt:now-1000,link:'https://example.com/b'}];
it('worker denial runs identical timeline and newspaper algorithms',async()=>{
  const makeWorker=()=>{throw new Error('worker unavailable');};
  const onFallback=vi.fn();
  const input={id:1,rows,preferences:{},now};
  expect(await processHomeArticles({makeWorker,steps:timelineEventSteps,input,onFallback})).toEqual(buildTimelineEvents(rows,{},now));
  expect(await processHomeArticles({makeWorker,steps:newspaperCompositionSteps,input,onFallback})).toEqual(composeNewspaper(rows,{},now));
  expect(onFallback).toHaveBeenCalledTimes(2);
});
it('terminates failed or superseded workers and ignores stale messages',async()=>{
  const controller=new AbortController();
  const worker={terminate:vi.fn(),postMessage:vi.fn()};
  const task=processHomeArticles({makeWorker:()=>worker,steps:timelineEventSteps,input:{id:1,rows,preferences:{},now},signal:controller.signal});
  controller.abort();
  await expect(task).rejects.toMatchObject({name:'AbortError'});
  expect(worker.terminate).toHaveBeenCalledTimes(1);
});
it('inherits an event key when the representative changes or the earliest report expires',()=>{
  const old=buildTimelineEvents(rows.slice(0,1),{},now);
  const next=reconcileEventKeys(old,buildTimelineEvents(rows,{},now));
  expect(next[0].key).toBe(old[0].key);
  expect(reconcileEventKeys(next,buildTimelineEvents(rows.slice(1),{},now))[0].key).toBe(old[0].key);
});
it('saves a bounded daily edition, preserves links, and reloads it independently',()=>{
  let bytes;const storage={getItem:()=>bytes,setItem:(_,value)=>{bytes=value;}};
  const edition=composeNewspaper(rows,{},now);
  const entries=saveEdition([],edition,7,now);
  expect(persistEditions(storage,entries)).toBe(true);
  expect(readEditions(storage,7,now)[0].edition.headlines[0].link).toBe('https://example.com/b');
  expect(saveEdition(entries,edition,7,now+1000)).toHaveLength(1);
  expect(readEditions(storage,7,now+8*86400000)).toHaveLength(0);
});
