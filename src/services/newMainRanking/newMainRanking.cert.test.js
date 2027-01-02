import { describe, expect, it } from 'vitest';
import { createNewRankingPreference, NEW_RANKING_KEY } from '../../utils/newRankingPreference.js';
import { buildStoryInfoText } from '../../utils/storyMeta.js';
import { rankMainStories } from '../storyRanking/index.js';
import { arrangeMain } from './arrange.js';
import { listLimits, readableFeeds, storyFinder, toCards } from './load.js';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const row = (title, source, url, hours = 2, summary = '') => ({ title, summary, source, url, publishedAt: NOW - hours * 3_600_000 });
const quake = [
  row('Earthquake of magnitude 7.1 kills 40 in Japan', 'BBC World', 'https://www.bbc.com/news/articles/a1'),
  row('Japan earthquake: 40 dead after magnitude 7.1 quake', 'The Hindu International', 'https://www.thehindu.com/news/international/japan-quake/article1.ece', 3),
];
const snapshot = {
  schemaVersion: 1, fetchedAt: NOW - 60_000,
  sections: {
    topStories: [quake[0]],
    world: [...quake, row('France parliament passes budget after long debate', 'BBC World', 'https://www.bbc.com/news/articles/a2')],
    india: [row('Supreme Court upholds new election law', 'NDTV', 'https://www.ndtv.com/india-news/court-1')],
    tn: [row('Chennai: two killed in bus accident near Guindy', 'The Hindu Chennai', 'https://www.thehindu.com/news/cities/chennai/bus/article2.ece')],
    muscat: [row('Muscat Municipality closes road in Ruwi for repair', 'Times of Oman', 'https://timesofoman.com/article/1')],
  },
};
const settings = { sections: { india: { enabled: true, count: 5 }, chennai: { enabled: true, count: 8 }, local: { enabled: true, count: 5 } } };
const cards = (own = settings) => { const feeds = readableFeeds(snapshot, own, NOW); return toCards(arrangeMain({ sections: feeds, limits: listLimits(own), now: NOW }), feeds); };

describe('the switch', () => {
  it('is off until somebody turns it on, and remembers it on this device', () => {
    const store = new Map();
    const storage = () => ({ getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) });
    const preference = createNewRankingPreference(storage);
    expect(preference.get()).toBe(false);
    let told = 0;
    const stop = preference.subscribe(() => { told += 1; });
    preference.set(true);
    expect([preference.get(), store.get(NEW_RANKING_KEY), createNewRankingPreference(storage).get(), told]).toEqual([true, 'on', true, 1]);
    preference.set(false);
    stop();
    expect([preference.get(), store.size, told]).toEqual([false, 0, 2]);
  });

  it('stays off when the device has no storage', () => {
    expect(createNewRankingPreference(() => { throw new Error('blocked'); }).get()).toBe(false);
  });
});

describe('the new lists for Main', () => {
  it('shows exactly what the measured ranking shows', () => {
    const measured = rankMainStories(snapshot.sections, { now: NOW }).shown;
    const lists = cards();
    for (const [page, section] of [['topStories', 'topStories'], ['world', 'world'], ['india', 'india'], ['chennai', 'chennai'], ['local', 'muscat']]) {
      expect(lists[page].slice(0, measured[section].length).map(card => card.url)).toEqual(measured[section].map(item => item.story.url));
    }
  });

  it('shows an event once and keeps its other reports as sources', () => {
    const all = Object.values(cards()).flat();
    const events = all.filter(card => /quake/i.test(card.title));
    expect(events).toHaveLength(1);
    expect(events[0].sourceCount).toBe(2);
    expect(events[0].newsEvidenceRows.map(report => report.url).sort()).toEqual(quake.map(report => report.url).sort());
    expect(events[0].eventLinks).toHaveLength(1);
    expect([events[0].eventLinks[0].from, events[0].eventLinks[0].to].sort()).toEqual(quake.map(report => report.url).sort());
    expect(events[0].eventLinks[0].rule).toBeTruthy();
    expect(events[0].headline).toBe(events[0].title);
  });

  it('finds the other reports of a story for its critique, also when today\'s ranking shows it', () => {
    const feeds = readableFeeds(snapshot, settings, NOW);
    const withReports = storyFinder(arrangeMain({ sections: feeds, limits: listLimits(settings), now: NOW }).events, feeds);
    const today = { ...quake[1], id: 'today-1' };
    const whole = withReports(today);
    expect([whole.id, whole.title]).toEqual(['today-1', today.title]);
    expect(whole.newsEvidenceRows.map(report => report.url).sort()).toEqual(quake.map(report => report.url).sort());
    expect(whole.eventLinks).toHaveLength(1);
    expect(withReports(snapshot.sections.india[0]).newsEvidenceRows).toEqual([]);
  });

  it('respects blocked words, hidden sections and the reader\'s counts', () => {
    expect(Object.values(cards({ ...settings, feedBlockedKeywords: ['budget'] })).flat().some(card => /budget/.test(card.title))).toBe(false);
    expect(listLimits(settings)).toEqual({ topStories: 25, world: 10, india: 10, chennai: 13, local: 10 });
    const hidden = cards({ sections: { india: { enabled: false } } });
    expect(Object.keys(hidden)).toEqual(['topStories', 'world']);
    expect(hidden.topStories.some(card => /Supreme Court/.test(card.title))).toBe(true);
  });

  it('says in the story details which rules gave the story its place', () => {
    const text = buildStoryInfoText(cards().topStories[0], { includeScoreBreakdown: true, expectTopStoryRank: true });
    expect(text).toMatch(/New story ranking\nPoints: \d/);
    expect(text).toMatch(/\[[a-z_]+\.json v\d+\]/);
  });
});
