import {describe,it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {classifySectionsDelivery,probeSectionsPublication} from '../../../scripts/sections_publication_watch.mjs';
const at=Date.parse('2026-12-07T13:18:23Z'),h=3600000,sha256='a'.repeat(64);
const old={at,sha256,checked:true,verified:true,fresh:false,contentHash:'a'.repeat(12)};
describe('Sections delivery forensics',()=>{
 it('replays the missed Dec 7 slot only with observed schedule history',()=>{
  const input={live:old,missedSlot:at+3*h,now:at+13*h};
  expect(classifySectionsDelivery(input).condition).toBe('snapshot-expired');
  expect(classifySectionsDelivery({...input,historyObserved:true}).condition).toBe('collector-missed');
 });
 it('distinguishes a newer collector commit from a missing or failed collector',()=>{
  expect(classifySectionsDelivery({live:old,source:{at:at+13*h,sha256:'b'.repeat(64)},now:at+13*h}).action).toBe('republish-without-collecting');
  expect(classifySectionsDelivery({live:old,run:{startedAt:at+3*h,conclusion:'failure'},now:at+13*h}).condition).toBe('collection-failed');
 });
 it('does not call a newer public result a verified recovery if its bytes disagree with Pages',async()=>{
  const payload=JSON.stringify({schemaVersion:2,fetchedAt:at+13*h,contentHash:'b'.repeat(12),sections:Object.fromEntries(['world','topStories'].map(key=>[key,[{title:key,url:'https://example.com/'+key,publishedAt:at+12*h}]]))});
  const digest=createHash('sha256').update(payload).digest('hex');
  const fake=hash=>async url=>new Response(url.pathname.endsWith('receipt.json')?JSON.stringify({version:1,snapshots:{'newsdata/sections_latest.json':hash}}):payload);
  const page='https://example.com/public/';
  expect((await probeSectionsPublication(page,{now:at+13*h+1000,fetcher:fake(sha256)})).condition).toBe('live-unverified');
  expect((await probeSectionsPublication(page,{now:at+13*h+1000,fetcher:fake(digest)})).condition).toBe('healthy');
  expect((await probeSectionsPublication(page,{now:at+13*h+1000,fetcher:fake(digest),session:{at,contentHash:old.contentHash}})).condition).toBe('session-behind');
 });
});
