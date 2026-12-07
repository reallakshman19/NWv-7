import { expect, it, vi } from 'vitest';
import { loadAppSections, sectionPreferenceKey } from './appSectionsRequest.js';

it('coalesces the shared Main and Buzz read for the same request, but not a hard refresh', async () => {
  const load = vi.fn().mockResolvedValue({ ok: true });
  const auto = loadAppSections(load, { forceRefresh: true });
  expect(loadAppSections(load, { reader: true })).toBe(auto);
  await auto;
  await loadAppSections(load, { reader: true });
  expect(load).toHaveBeenCalledTimes(1);
  const hard = loadAppSections(load, { forceRefresh: true, hardRefresh: true });
  expect(loadAppSections(load, { reader: true })).toBe(hard);
  await hard;
  expect(load).toHaveBeenCalledTimes(2);
  expect(load.mock.lastCall[0]).toMatchObject({ hardRefresh: true, forceRefresh: true });
});

it('does not join work running under different news preferences', async () => {
  const load = vi.fn().mockResolvedValue({ ok: true });
  const first = loadAppSections(load, { preferenceKey: 'a' });
  const second = loadAppSections(load, { preferenceKey: 'b', reader: true });
  expect(second).not.toBe(first);
  await Promise.all([first, second]);
  expect(load).toHaveBeenCalledTimes(2);
  expect(sectionPreferenceKey({ weather: { activeCity: 'Muscat' } })).toBe(sectionPreferenceKey({}));
  expect(sectionPreferenceKey({ filteringMode: 'keyword' })).not.toBe(sectionPreferenceKey({}));
});

it('replays progressive sections to a joining reader and ignores superseded producer output',async()=>{
 let firstOptions,releaseFirst,releaseSecond;
 const loader=vi.fn(options=>new Promise(resolve=>{
  if(!firstOptions){firstOptions=options;releaseFirst=resolve;}
  else releaseSecond=resolve;
 }));
 const a=vi.fn(),b=vi.fn(),c=vi.fn();
 const first=loadAppSections(loader,{preferenceKey:'a',onSection:a});
 await Promise.resolve();
 firstOptions.onSection({section:'world',items:[{id:'real-row'}]});
 expect(loadAppSections(loader,{preferenceKey:'a',reader:true,onSection:b})).toBe(first);
 expect(a).toHaveBeenCalledTimes(1);expect(b).toHaveBeenCalledTimes(1);
 const second=loadAppSections(loader,{preferenceKey:'b',onSection:c});
 await Promise.resolve();
 expect(firstOptions.signal.aborted).toBe(true);
 firstOptions.onSection({section:'india',items:[]});
 expect(a).toHaveBeenCalledTimes(1);expect(b).toHaveBeenCalledTimes(1);expect(c).not.toHaveBeenCalled();
 releaseFirst({ok:true});releaseSecond({ok:true});await Promise.all([first,second]);
});
