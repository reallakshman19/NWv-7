import { describe, expect, it } from 'vitest';
import { normalizeHomeMode, normalizeTimelineSettings } from './homeSettings.js';
import { buildTimeline } from './timeline/timelineEngine.js';
import { composeNewspaper } from './newspaper/newspaperEngine.js';
const now = 1700000000000;
const rows = [{key:'old',publishedAt:now-48*3600000,impactScore:99},{key:'lead',publishedAt:now-3600000,impactScore:9},{key:'latest',publishedAt:now-1000,impactScore:1},{key:'unknown',publishedAt:null,impactScore:0}];
describe('independent home layouts', () => {
  it('normalizes invalid saved modes without blocking', () => {
    expect(normalizeHomeMode('unknown')).toBe('classic');
    expect(normalizeHomeMode('timeline')).toBe('timeline');
    expect(normalizeTimelineSettings({hours:0,limit:999})).toEqual({hours:1,limit:500});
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
