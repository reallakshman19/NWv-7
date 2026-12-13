import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {collectStoryFirstMedia,storyFirstArchiveMedia,storyFirstMediaRow} from './insightStoryFirstMedia.js';
import {articleImageCandidates,mediaResponseRank} from '../features/home/articlePresentation.js';
const snapshot=JSON.parse(readFileSync('public/newsdata/sections_latest.json','utf8'));
const reference=snapshot.fetchedAt;
const actual=Object.values(snapshot.sections).flat().filter(r=>r.source&&r.url&&articleImageCandidates(r,reference).some(u=>mediaResponseRank(r,u,reference)!==2)&&!/^https?:\/\/news\.google\.com/i.test(r.url));
const first=actual[0],second=actual.find(r=>r.url!==first?.url);
const subset=rows=>({...snapshot,sections:{topStories:rows}});
const indexFor=rows=>{const index=new Map();collectStoryFirstMedia(index,subset(rows),reference);return index;};
describe('story-first presentation: existing publisher media',()=>{
 it('keeps the exact article and source from a real Sections report',()=>{
  expect(actual.length).toBeGreaterThan(1);
  const media=storyFirstArchiveMedia(indexFor([first]),first.url);
  expect(media.link).toBe(first.url);expect(media.source).toBe(first.source);
  expect(articleImageCandidates(first,reference)).toContain(media.imageUrl);
 });
 it('never transfers another article photo to an unmatched anchor',()=>{
  expect(storyFirstArchiveMedia(indexFor([first]),second.url)).toBeUndefined();
 });
 it('ignores a snapshot after the publication reference',()=>{
  const index=new Map();collectStoryFirstMedia(index,subset([first]),reference-1);
  expect(index.size).toBe(0);
 });
 it('rejects an explicit withdrawal even if the article still carries an image',()=>{
  const index=indexFor([first]);collectStoryFirstMedia(index,subset([{...first,status:'withdrawn'}]),reference);
  expect(storyFirstArchiveMedia(index,first.url)).toBeNull();
  expect(storyFirstMediaRow({anchorUrl:first.url,imageUrl:articleImageCandidates(first,reference)[0],imageMedia:null})).toBeNull();
 });
 it('rejects cross-article media even with a valid image URL',()=>{
  const media=storyFirstArchiveMedia(indexFor([first]),first.url);
  expect(storyFirstMediaRow({anchorUrl:second.url,imageMedia:media})).toBeNull();
 });
 it('supports the original single-image publication contract',()=>{
  const imageUrl=articleImageCandidates(first,reference)[0];
  expect(storyFirstMediaRow({rankAnchors:[{url:first.url}],imageUrl}).imageUrl).toBe(imageUrl);
 });
 it('does not change the input reports or their ordering',()=>{
  const before=JSON.stringify(snapshot);const index=new Map();
  collectStoryFirstMedia(index,snapshot,reference);
  expect(JSON.stringify(snapshot)).toBe(before);
 });
});
