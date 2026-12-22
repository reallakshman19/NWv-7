import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_HUB_SETTINGS, RETIRED_ENTERTAINMENT_TERMS, normalizeHubSettings } from '../../config/hubCategories.js';
import { DEFAULT_SETTINGS } from '../../utils/storage.js';
import { classifyHubStory, entertainmentTerms, hasTrendSignal } from './hubClassifier.js';
import { buildHubFeed, keywordPreference, placeHubStories, spreadPublishers } from './hubFeed.js';

const NOW = Date.parse('2026-12-22T09:00:00Z');
const H = 3_600_000;
let id = 0;
const story = (title, more = {}) => ({ id: `s${id += 1}`, title, source: 'Desk', url: `https://news.example/${id}/item`, publishedAt: NOW - H, ...more });
const fixture = JSON.parse(fs.readFileSync(new URL('../__fixtures__/hubStories.json', import.meta.url)));
const byLane = rows => rows.reduce((lanes, row) => ({ ...lanes, [row.section]: [...(lanes[row.section] || []), { ...row, _buzzRetained: true }] }), {});

describe('Hub sorting on the 22 December snapshot', () => {
  const placed = placeHubStories(byLane(fixture.stories));
  it('leaves under 15% of Entertainment unsorted (it was 48%)', () => {
    const rows = placed.filter(row => row.hubCategory === 'entertainment');
    expect(rows.length).toBeGreaterThan(50);
    expect(rows.filter(row => row.hubSub === 'other').length / rows.length).toBeLessThan(0.15);
  });
  it('gives every story exactly one home', () => {
    expect(new Set(placed.map(row => row.url || row.id)).size).toBe(placed.length);
    expect(placed.some(row => row.hubCategory === 'ai')).toBe(true);
  });
  it('admits nothing to Social without a trend signal', () => {
    expect(placed.filter(row => row.hubCategory === 'social').every(hasTrendSignal)).toBe(true);
  });
});

describe('Hub sorting rules', () => {
  it('matches whole words, so "Got Latent" is not Game of Thrones', () => {
    expect(classifyHubStory(story("India's Got Latent returns with a new season"), 'entertainment')?.sub).not.toBe('hollywood');
  });
  it('trusts a single-sport desk over a shared phrase', () => {
    expect(classifyHubStory(story('Start of Afghanistan Premier League pushed back', { hubGroup: 'cricket' }), 'sports')).toEqual({ category: 'sports', sub: 'cricket' });
  });
  it('files space stories from a science desk under Space', () => {
    expect(classifyHubStory(story('SpaceX catches booster after Starship launch', { hubGroup: 'science' }), 'science').sub).toBe('space');
  });
  it('separates US leagues from the sports shown by default', () => {
    const feed = buildHubFeed({ sports: [story('Lakers beat Celtics in NBA thriller', { url: 'https://sports.ndtv.com/us/nba/lakers' }), story('India name squad for Zimbabwe ODIs')] }, { now: NOW });
    const sports = feed.categories.find(row => row.id === 'sports');
    expect(sports.stories.map(card => card.hubSub)).toEqual(['cricket']);
    expect(sports.subs.find(sub => sub.id === 'us-leagues')).toMatchObject({ off: true, available: 1 });
  });
  it('honours words the reader added or removed, and drops only the old ambiguous defaults', () => {
    const offered = DEFAULT_SETTINGS.buzzRegionKeywords;
    const terms = saved => entertainmentTerms({ buzzRegionKeywords: saved }, offered);
    expect(terms({ tamil: [...offered.tamil, 'my star'] }).tamil).toContain('my star');
    expect(terms({ tamil: offered.tamil.filter(word => word !== 'vijay') }).tamil).not.toContain('vijay');
    expect(terms({ hollywood: [...offered.hollywood, ...RETIRED_ENTERTAINMENT_TERMS.hollywood] }).hollywood).not.toContain('got');
    expect(terms({ hollywood: [...offered.hollywood, 'drake'] }).hollywood).toContain('drake');
  });
});

describe('Hub grouping and ranking', () => {
  const report = (source, title, more) => story(title, { source, ...more });
  it('shows one card for one story, with every publisher', () => {
    const feed = buildHubFeed({ sports: [
      report('ESPNcricinfo', 'Fraser-McGurk smashes 32-ball century, the fastest in BBL history', { hubGroup: 'cricket' }),
      report('BBC Sport', 'Fraser-McGurk hits fastest BBL century off 32 balls', { hubGroup: 'cricket' }),
      report('The Hindu', 'Ranji Trophy: Tamil Nadu bowled out by Vidarbha', { hubGroup: 'cricket' }),
      report('NDTV', 'Zimbabwe tour: selectors to meet on Friday', { hubGroup: 'cricket' }),
    ] }, { now: NOW });
    const [first] = feed.categories.find(row => row.id === 'sports').stories;
    expect(first.sourceCount).toBe(2);
    expect(first.reports).toHaveLength(2);
  });
  it('prefers fresh stories, boosts chosen words and pins favourites', () => {
    const lanes = { business: [story('Nifty closes flat', { publishedAt: NOW - 40 * H }), story('Sensex opens higher on Monday')] };
    const titles = settings => buildHubFeed(lanes, { settings, now: NOW }).categories.find(row => row.id === 'business').stories.map(card => card.title);
    expect(titles(null)[0]).toMatch(/Sensex/);
    const pinned = buildHubFeed(lanes, { settings: { hub: { favourites: ['Nifty'] } }, now: NOW });
    expect(pinned.favourites.map(card => card.favourite)).toEqual(['Nifty']);
    expect(titles({ hub: { favourites: ['Nifty'] } })).toHaveLength(2);
    const config = { enabled: true, positiveKeywords: ['launch'], positiveMultiplier: 3, negativeKeywords: ['rumour'], negativeMultiplier: 3, filterThreshold: 0 };
    expect(keywordPreference('Phone launch', config)).toBeGreaterThan(0);
    expect(keywordPreference('Phone rumour', config)).toBeLessThan(0);
    expect(keywordPreference('Phone launch', { ...config, enabled: false })).toBe(0);
    expect(keywordPreference('Phone launch', { ...config, filterThreshold: 9 })).toBe(-1);
  });
  it('stops one publisher filling the top of a category', () => {
    const cards = [...Array(6)].map((_, at) => ({ source: 'Loud', score: 1 - at * 0.01, latestAt: 1 })).concat({ source: 'Quiet', score: 0.85, latestAt: 1 });
    expect(spreadPublishers(cards).findIndex(card => card.source === 'Quiet')).toBeLessThan(4);
    expect(spreadPublishers(cards)).toHaveLength(7);
  });
  it('hides Social while it is thin and respects order and switches', () => {
    const feed = buildHubFeed({ social: [story('A viral trend sweeps Chennai')] }, { settings: { hub: { order: ['science', 'sports'], hidden: ['ai'] } }, now: NOW });
    expect(feed.categories.find(row => row.id === 'social')).toMatchObject({ hidden: true, switchedOff: false });
    expect(feed.visible.map(row => row.id).slice(0, 2)).toEqual(['science', 'sports']);
    expect(feed.visible.some(row => row.id === 'ai')).toBe(false);
  });
});

describe('Entertainment sorting', () => {
  const show = (title, source = 'NDTV Movies', more = {}) => ({ title, source, url: `https://example.com/${encodeURIComponent(title)}`, publishedAt: NOW - H, buzzSection: 'entertainment', _buzzRetained: true, ...more });
  const homes = stories => Object.fromEntries(placeHubStories({ entertainment: stories }).map(row => [row.title, `${row.hubCategory}/${row.hubSub}`]));
  it('uses names, Hindi headline words and trade papers', () => {
    const cases = {
      'Aditya Dhar On 1 Year Of Dhurandhar': 'entertainment/hindi',
      'Naga Chaitanya Reveals Why He Avoids First-Day Theatre Visits': 'entertainment/south',
      'Ahead Of Bigg Boss 20 Finale, An Honest Review': 'entertainment/tv',
      'Avengers Doomsday Assembles Everyone Except A Good Story': 'entertainment/hollywood',
    };
    expect(homes(Object.keys(cases).map(title => show(title)))).toEqual(cases);
    const trade = show('Vue Weighs $2 Billion Bid', 'Variety', { url: 'https://variety.com/2026/film/vue' });
    expect(homes([trade])[trade.title]).toBe('entertainment/hollywood');
  });
  it('reads "Vikram Bhatt" as the Hindi director, not the actor Vikram', () => {
    const title = "Vikram Bhatt's Father And Veteran Cinematographer Pravin Bhatt Dies At 90";
    expect(homes([show(title)])[title]).not.toBe('entertainment/tamil');
  });
  it('files an unknown film with stories that name it and its actors, unless they disagree', () => {
    const lone = 'Gunmaaster Zeta Sees Drop On Day 8';
    expect(homes([show(lone)])[lone]).toBe('entertainment/other');
    expect(homes([show(lone), show("Gunmaaster Zeta Review: Emraan Hashmi's Film Is A Must-Watch")])[lone]).toBe('entertainment/hindi');
    expect(homes([show(lone), show('Gunmaaster Zeta Review: Emraan Hashmi Shines'), show('Naga Chaitanya Praises Gunmaaster Zeta')])[lone]).toBe('entertainment/other');
  });
});

describe('Hub settings', () => {
  it('drops unknown values, keeps an explicit empty list and appends new categories', () => {
    expect(normalizeHubSettings(undefined)).toEqual(DEFAULT_HUB_SETTINGS);
    const value = normalizeHubSettings({ order: ['gaming', 'nope', 'gaming'], hidden: ['nope'], hiddenSubs: [], favourites: [' CSK ', 'csk', '', 5] });
    expect(value.order[0]).toBe('gaming');
    expect(new Set(value.order)).toEqual(new Set(DEFAULT_HUB_SETTINGS.order));
    expect(value).toMatchObject({ hidden: [], hiddenSubs: [], favourites: ['CSK'] });
  });
});
