import {describe,expect,it,vi,afterEach} from 'vitest';
import {chooseRetainedSections,rememberSectionPublication,retainedSections} from './sectionsReadingFallback.js';
const original=Date.parse('2026-12-07T13:18:23Z');
const expiry=original+12*3600000;
const story=(id,at=original)=>({title:id,url:'https://example.com/'+id,publishedAt:at-60000});
const packet=(at=original,sections={topStories:[story('top')],world:[story('world')]})=>({schemaVersion:2,fetchedAt:at,contentHash:'7642efed72b6',sections});
afterEach(()=>vi.useRealTimers());
describe('December 7 Sections incident: bounded reading-only continuity',()=>{
 it('keeps actual dated Top Stories and World available past the 12-hour mark without altering timestamps',()=>{
  const snapshot=packet();
  expect(retainedSections(snapshot,expiry).stale).toBe(false);
  const after=retainedSections(snapshot,expiry+1);
  expect(after).toMatchObject({at:original,stale:true,sections:{topStories:[story('top')],world:[story('world')]}});
  expect(retainedSections(snapshot,original+8*86400000)).toBeNull();
 });
 it('rejects corrupt, future, withdrawn and unsafe snapshots',()=>{
  expect(retainedSections({...packet(),schemaVersion:99},expiry)).toBeNull();
  expect(retainedSections(packet(expiry+3600000),expiry)).toBeNull();
  expect(retainedSections(packet(original,{topStories:[{...story('bad'),url:'javascript:0'},{...story('withdrawn'),status:'retracted'}],world:[{...story('gone'),expiryAt:expiry-1}]}),expiry)).toBeNull();
 });
 it('keeps both lanes and never chooses a late older response over a recovered one',()=>{
  vi.useFakeTimers();vi.setSystemTime(expiry+60000);
  rememberSectionPublication(packet(expiry,{topStories:[story('new',expiry)]}));
  rememberSectionPublication(packet());
  expect(chooseRetainedSections(packet(),expiry+60000)).toMatchObject({
   topStories:{source:'session',at:expiry,items:[story('new',expiry)]},
   world:{source:'session',at:original,items:[story('world')]},
  });
 });
});
