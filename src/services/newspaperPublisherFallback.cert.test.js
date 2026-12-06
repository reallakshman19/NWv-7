import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCurrentNewspaperPublication, loadCurrentNewspaper, normalizeNewspaperEdition, newspaperFromSections } from './newspaperEditionService.js';

const hour=3600000, now=Date.parse('2026-12-05T06:00Z');
const make=(host,stamp=now-hour,id='story')=>({title:`Published ${id}`,url:'https://'+host+'/'+id,publishedAt:stamp,publishedAtSource:'feed_published',timestampConfidence:'high'});
const page=articles=>[{page:'Headlines',articles}];
const envelope=(sources,at=now)=>({lastUpdated:at,sources});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});

describe('Newspaper publisher-specific fallback and dates',()=>{
 it('keeps the primary publisher rows and fills only the missing publisher from the alternate route',async()=>{
  vi.stubEnv('VITE_PUBLISHED_SNAPSHOT_BASE_URL','https://snapshots.example.test/');
  vi.stubGlobal('window',{location:new URL('https://app.example.test/app/')});
  const original=make('www.thehindu.com',now-3*hour,'original');
  const alternative=make('indianexpress.com',now-8*hour,'alternate');
  const fetchImpl=vi.fn()
   .mockResolvedValueOnce({ok:true,json:async()=>envelope({THE_HINDU:page([original])},now-hour)})
   .mockResolvedValueOnce({ok:true,json:async()=>envelope({
    THE_HINDU:page([make('www.thehindu.com',now-hour,'must-not-replace')]),
    INDIAN_EXPRESS:page([alternative]),
   },now-2*hour)});
  const partial=vi.fn();
  const found=await fetchCurrentNewspaperPublication({fetchImpl,now,coverMissing:true,onPartial:partial});
  expect(partial.mock.calls[0][0].sourceStatus.THE_HINDU.count).toBe(1);
  expect(found.sources.THE_HINDU[0].articles[0].title).toBe(original.title);
  expect(found.sourceStatus.THE_HINDU).toMatchObject({route:'publisher',acquiredAt:now-hour,latestPublishedAt:original.publishedAt});
  expect(found.sourceStatus.INDIAN_EXPRESS).toMatchObject({route:'alternate-publisher',acquiredAt:now-2*hour,latestPublishedAt:alternative.publishedAt});
 });
 it('uses the verified same-publisher Sections fallback independently without guessing time or relabeling content',async()=>{
  const original=make('www.thehindu.com',now-hour,'primary');
  const ok=make('indianexpress.com',now-6*hour,'from-sections');
  const primary=normalizeNewspaperEdition(envelope({THE_HINDU:page([original])}),now);
  const fallback=newspaperFromSections({fetchedAt:now-2*hour,sections:{local:[
   ok,make('other.example',now-hour,'foreign'),make('dinamani.com',now-50*hour,'expired'),
   {...make('dailythanthi.com',now-hour,'untimed'),publishedAtSource:'fetch_time_fallback'},
  ]}},now);
  const found=await loadCurrentNewspaper({now,fetchPublication:vi.fn().mockResolvedValue(primary),fetchSections:vi.fn().mockResolvedValue(fallback)});
  expect(found.sources.INDIAN_EXPRESS[0].articles[0].publishedAt).toBe(ok.publishedAt);
  expect(found.sourceStatus.INDIAN_EXPRESS).toMatchObject({route:'sections',latestPublishedAt:ok.publishedAt,acquiredAt:now-2*hour});
  expect(found.sourceStatus.THE_HINDU.route).toBe('publisher');
  expect(found.sourceStatus.DINAMANI.status).toBe('unavailable');
  expect(found.sourceStatus.DAILY_THANTHI.status).toBe('unavailable');
 });
 it('retains only previous still-verified rows after a publisher fails, with its original date and an honest label',async()=>{
  const old=make('indianexpress.com',now-20*hour,'last-good');
  const previous=normalizeNewspaperEdition(envelope({INDIAN_EXPRESS:page([old])},now-10*hour),now);
  const primary=normalizeNewspaperEdition(envelope({THE_HINDU:page([make('thehindu.com')])}),now);
  const failed=vi.fn().mockRejectedValue(new Error('offline'));
  const r=await loadCurrentNewspaper({now,previous,fetchPublication:vi.fn().mockResolvedValue(primary),fetchSections:failed});
  expect(r.sourceStatus.INDIAN_EXPRESS).toMatchObject({status:'retained',latestPublishedAt:old.publishedAt,acquiredAt:now-10*hour});
  const expired=await loadCurrentNewspaper({now:now+30*hour,previous,fetchPublication:vi.fn().mockResolvedValue(primary),fetchSections:failed});
  expect(expired.sourceStatus.INDIAN_EXPRESS.status).toBe('unavailable');
  await expect(loadCurrentNewspaper({now,fetchPublication:failed,fetchSections:failed})).rejects.toThrow(/No verified recent/);
 });
 it('does not use fallback when all four sources qualify and rejects credentialed publisher links',async()=>{
  const rows={THE_HINDU:page([make('www.thehindu.com')]),INDIAN_EXPRESS:page([make('indianexpress.com')]),
   DINAMANI:page([make('www.dinamani.com')]),DAILY_THANTHI:page([make('www.dailythanthi.com')])};
  const section=vi.fn();
  const primary=normalizeNewspaperEdition(envelope(rows),now);
  const checked=await loadCurrentNewspaper({now,fetchPublication:vi.fn().mockResolvedValue(primary),fetchSections:section});
  expect(checked).toBe(primary);
  expect(section).not.toHaveBeenCalled();
  expect(()=>normalizeNewspaperEdition(envelope({THE_HINDU:page([make('user@www.thehindu.com')])}),now)).toThrow(/No verified/);
 });
});
