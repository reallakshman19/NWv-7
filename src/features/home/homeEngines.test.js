import { describe, expect, it } from 'vitest';
import { normalizeHomeMode, normalizeTimelineSettings } from './homeSettings.js';
import { buildTimeline, buildTimelineEvents, timelineBuckets } from './timeline/timelineEngine.js';
import { composeNewspaper } from './newspaper/newspaperEngine.js';
const now = 1700000000000;
const rows = [{key:'old',publishedAt:now-48*3600000,impactScore:99},{key:'lead',publishedAt:now-3600000,impactScore:9},{key:'latest',publishedAt:now-1000,impactScore:1},{key:'unknown',publishedAt:null,impactScore:0}];
describe('independent home layouts', () => {
  it('normalizes invalid saved modes without blocking', () => {
    expect(normalizeHomeMode('unknown')).toBe('classic');
    expect(normalizeHomeMode('timeline')).toBe('timeline');
    expect(normalizeTimelineSettings({hours:0,limit:999})).toMatchObject({hours:1,limit:500});
  });
  it('timeline selects chronological articles independently of editorial rank', () => {
    expect(buildTimeline(rows,{hours:24},now).map(x=>x.key)).toEqual(['latest','lead','unknown']);
  });
  it('newspaper uses disjoint zones and includes text-only articles', () => {
    const edition=composeNewspaper(rows,{headlinesCount:1,leadsCount:1,briefsCount:1,enableImages:false},now);
    expect(edition.headlines.map(x=>x.key)).toEqual(['lead']);
    expect(edition.leads.map(x=>x.key)).toEqual(['latest']);
    expect(edition.briefs.map(x=>x.key)).toEqual(['unknown']);
    expect(edition.enableImages).toBe(false);
  });
});

it('honors different headline counts without overlapping editorial zones', () => {
  const edition=composeNewspaper(rows,{headlinesCount:2,leadsCount:1,briefsCount:3},now);
  expect(edition.headlines.map(x=>x.key)).toEqual(['lead','latest']);
  expect(edition.leads.map(x=>x.key)).toEqual(['unknown']);
  expect(edition.briefs).toEqual([]);
});

const reports=[
  {key:'a',title:'Chennai airport runway reopens after heavy rain',publishedAt:now-1000,source:'A',section:'chennai',impactScore:9,eventId:'runway'},
  {key:'b',title:'Airport runway reopening in Chennai confirmed by authorities',publishedAt:now-2000,source:'B',section:'chennai',impactScore:8,eventId:'runway'},
  {key:'c',title:'Chennai airport runway reopens after heavy rain',publishedAt:now-3000,source:'C',section:'chennai',impactScore:7,eventId:'separate-event'},
  {key:'d',title:'Oman announces new public transport service',publishedAt:now-4000,source:'D',section:'local',impactScore:6},
  {key:'e',title:'Publication date is unavailable',publishedAt:null,source:'E',section:'world'}
];
it('preserves related reports and does not join conflicting explicit event IDs',()=>{
  const events=buildTimelineEvents(reports,{historyDepth:1},now);
  expect(events.map(e=>e.reportCount)).toEqual([2,1,1,1]);
  expect(events[0].allReports.map(r=>r.key)).toEqual(['a','b']);
  expect(events[0].hiddenReports).toBe(1);
  expect(timelineBuckets(events,'day').at(-1).key).toBe('unknown');
  expect(buildTimelineEvents(reports,{groupEvents:false},now)).toHaveLength(5);
});
it('newspaper retains related links but uses disjoint editorial representatives',()=>{
  const result=composeNewspaper(reports,{headlinesCount:2,leadsCount:2,briefsCount:2},now);
  const selected=[...result.headlines,...result.leads,...result.briefs];
  expect(selected).toHaveLength(4);
  expect(selected.find(r=>r.key==='a').relatedCoverage.map(r=>r.key)).toEqual(['b']);
  expect(selected.some(r=>r.key==='c')).toBe(true);
  expect(new Set(selected.map(r=>r.key)).size).toBe(selected.length);
});
it('soft diversity favors another category without excluding remaining stories',()=>{
  const input=[
    {key:'1',title:'First economic announcement',publishedAt:now-100,source:'A',section:'business',impactScore:10},
    {key:'2',title:'Different market report',publishedAt:now-100,source:'A',section:'business',impactScore:9},
    {key:'3',title:'Public park opens',publishedAt:now-100,source:'B',section:'local',impactScore:8}
  ];
  const result=composeNewspaper(input,{headlinesCount:2,leadsCount:1,diversity:1},now);
  expect(result.headlines.map(r=>r.key)).toEqual(['1','3']);
  expect(result.leads.map(r=>r.key)).toEqual(['2']);
});

it('allows chronological Newspaper without publisher score or diversity influence',()=>{
 const result=composeNewspaper(rows,{editorialRanking:'chronological',diversity:1,headlinesCount:1,leadsCount:1,briefsCount:1},now);
 expect(result.headlines.map(x=>x.key)).toEqual(['latest']);
 expect(result.leads.map(x=>x.key)).toEqual(['lead']);
 expect(result.editorialRanking).toBe('chronological');
});
it('Classic editorial scores enrich Newspaper without imposing its narrow admission window',()=>{
 const input=[
 {key:'older',id:'older',title:'Older report about public transport',link:'https://www.bbc.com/news/older',source:'BBC',section:'local',publishedAt:now-20*3600000},
 {key:'fresh',id:'fresh',title:'Flood warning issued by authorities',link:'https://www.reuters.com/world/fresh',source:'Reuters',section:'world',publishedAt:now-60000},
 {key:'unknown',title:'No known publication date',link:'https://example.com/unknown',publishedAt:null},
 ];
 const result=composeNewspaper(input,{editorialRanking:'classic',headlinesCount:1,leadsCount:1,briefsCount:1},now);
 const selected=[...result.headlines,...result.leads,...result.briefs];
 expect(selected.map(x=>x.key).sort()).toEqual(['fresh','older','unknown']);
 expect(selected.find(x=>x.key==='fresh')._newspaperEditorialRank.normalizedScore).toEqual(expect.any(Number));
 expect(result.rankingFallback).toBe(false);
});
