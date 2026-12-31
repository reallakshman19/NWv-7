import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import headlines from '../../benchmarks/upahead/postponed-headlines.json';
import snapshot from '../../benchmarks/upahead/snapshot-2026-12-22/up_ahead.json';
import { isReleaseRoundup, postponesRelease } from './upAheadContentRules.js';
import { getVisibleUpAheadProjection } from './upAheadProjection.js';
import { mergeUpAheadData, sanitizeUpAheadData } from './upAheadService.js';
import { applyTabFilters } from './tabFilters.js';

const NOW = Date.parse('2026-12-31T08:00:00Z'), HOUR = 3_600_000, DAY = 24 * HOUR;
const settings = { upAhead: { locations: ['Chennai', 'Muscat'] } };
const story = (title, day, extra = {}) => ({
  id: title, title, summary: '', url: `https://example.org/${encodeURIComponent(title)}`, source: 'Example', sourceGroup: 'google_news', category: 'movies',
  city: null, region: 'india', publishedAt: NOW - DAY, observedAt: NOW - DAY, firstVisibleAt: NOW - DAY, dateConfidence: 'exact', plannerEligible: true,
  eventStartAt: day && Date.parse(`${day}T00:00:00Z`), eventEndAt: null, eventDateKey: day, datePrecision: day && 'day',
  expiryAt: day ? Date.parse(`${day}T00:00:00Z`) + 14 * DAY : NOW + 6 * DAY, ...extra,
});
const feed = (items, extra) => ({ schemaVersion: 1, fetchedAt: NOW - HOUR, items, pendingItems: [], ...extra });
const cards = (data, at = NOW) => { vi.setSystemTime(at); return getVisibleUpAheadProjection({ data, settings }); };
const shown = list => list.map(card => [card.title, card.time]);

beforeEach(() => { vi.useFakeTimers().setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

describe('postponed films', () => {
  it.each(headlines.postponed.map(row => row.title))('knows: %s', title => expect(postponesRelease(title)).toBe(true));
  it('leaves the date of a film whose headline only mentions another delay, or denies one', () => {
    // The second headline tells both stories; the collector keeps the day that it gives for the film that opens.
    const both = 'Asareeri postponed, Mysaa to release on January 1';
    expect(headlines.keepsItsDate.map(row => row.title).filter(title => title !== both && postponesRelease(title))).toEqual([]);
  });

  const old = story("Asareeri's January 1 release postponed", '2027-01-01');
  it('shows no date, sorts after dated films and stays reachable', () => {
    const { movieCards, laterItems } = cards(sanitizeUpAheadData(feed([old, story('Milan OTT release date: January 12', '2027-01-12')])));
    expect(shown(movieCards)).toEqual([['Milan OTT release date: January 12', 'Tue, 12 Jan'], [old.title, 'Postponed, no new date']]);
    expect(laterItems.movies).toEqual([]);
  });
  it('ends a week after the report, not two weeks after the old day', () => {
    const data = sanitizeUpAheadData(feed([old]));
    expect(cards(data, NOW + 5 * DAY).movieCards).toHaveLength(1);
    expect(cards(data, NOW + 7 * DAY).movieCards).toHaveLength(0);
  });
  it('joins the copy kept on the device with its corrected version', () => {
    const { occurrenceKey } = sanitizeUpAheadData(feed([story('Asareeri to release', '2027-01-01', { id: old.id, url: old.url })])).sections.movies[0];
    // As saved by a version of the app that did not know this rule.
    const device = sanitizeUpAheadData(feed([{ ...old, title: 'x' }]));
    device.sections.movies[0] = { ...device.sections.movies[0], title: old.title, occurrenceKey };
    device.timeline.forEach(day => day.items.forEach(item => { item.title = old.title; }));
    const corrected = story(old.title, null, { releaseStatus: 'postponed', observedAt: NOW, dateConfidence: 'unknown', plannerEligible: false });
    expect(shown(cards(mergeUpAheadData(device, feed([corrected], { fetchedAt: NOW }))).movieCards)).toEqual([[old.title, 'Postponed, no new date']]);
  });
  it('shows the new day that the collector found in the headline', () => {
    const moved = story('Asareeri release postponed to January 14', '2027-01-14', { releaseStatus: 'postponed' });
    expect(shown(cards(sanitizeUpAheadData(feed([moved]))).movieCards)).toEqual([[moved.title, 'Thu, 14 Jan']]);
  });
});

describe('release round-ups', () => {
  const roundups = [
    'OTT releases this week: Top 9 movies and series for a Merry Christmas', 'Hindi OTT Releases Today 17 Dec: Chor 2, Ramayana, Bae S2 Coleen Nolan',
    'New Friday South Indian OTT Releases (Dec 18, 2026): 5 Movies And Shows To Watch On Netflix, ZEE5 And JioHotstar',
    '6 new South Indian movies and OTT series releasing from Dec 28, 2026 to Jan 3, 2027', 'New Hindi series releasing on OTT from December 28, 2026 to January 3, 2027',
    'Upcoming OTT Releases: December 31 and January 1 Titles to Watch on Netflix and Other OTT Platforms', 'OTT & Theatrical Releases This Week From December 28 To January 3',
    'New Year OTT Releases 2027: What To Watch On Netflix And JioHotstar This January 1, 2027', 'Hindi OTT This Week: New Movies to Watch From December 21 to 27',
    'Hail Mary, Udumbanchola Vision, Once More: Tamil and Malayalam OTT releases in the week December 21 to December 27, 2026',
  ];
  const films = [
    'Sidhu releases this week on ManoramaMAX', 'New Hindi series Rangbaaz releasing on ZEE5 this week', 'Christmas Karma releases in theatres on December 25',
    'King review and release highlights: Shah Rukh Khan film gets brutal first reactions', 'Haiwaan: The Exclusive Cut to Premiere on Sony LIV on December 25 in Six Languages',
    'Singha Movie Release Date: Tamil Film Starring Kayal Chandran Arrives on January 29',
    'Producer-distributor asks filmmakers to reconsider January 1 releases amid bottleneck of over 8 films, including Asareeri and Mysaa',
  ];
  it('tells a list of releases from a story about one film', () => {
    expect(roundups.filter(title => !isReleaseRoundup({ title }))).toEqual([]);
    expect(films.filter(title => isReleaseRoundup({ title }))).toEqual([]);
    expect(isReleaseRoundup({ title: 'The Movies', sourceGroup: 'tmdb' })).toBe(false);
  });
  it('puts films first, now and later, loses no card and keeps the order through a filter', () => {
    const rows = [story(roundups[0], '2026-12-28'), story(films[0], '2026-12-30'), story(roundups[5], '2026-12-31'), story(films[5], '2027-01-29'),
      story('Top 10 movies releasing in February 2027', '2027-02-05'), story('Nikitha to hit theatres on February 19', '2027-02-19')];
    const { movieCards, laterItems } = cards(sanitizeUpAheadData(feed(rows)));
    expect(movieCards.map(card => card.title)).toEqual([films[0], films[5], roundups[0], roundups[5]]);
    expect(laterItems.movies.map(card => card.title)).toEqual(['Nikitha to hit theatres on February 19', 'Top 10 movies releasing in February 2027']);
    const streaming = applyTabFilters('releases', movieCards, { language: 'all', format: 'streaming', platform: 'all' }).items;
    expect(streaming.map(card => card.title)).toEqual([films[0], roundups[0], roundups[5]]);
  });
  it('keeps every release card of the frozen feed', () => {
    const at = snapshot.generatedAt;
    vi.setSystemTime(at);
    const { movieCards } = cards(sanitizeUpAheadData(snapshot), at);
    const first = movieCards.findIndex(isReleaseRoundup);
    expect(first).toBeGreaterThan(0);
    expect(movieCards.slice(first).every(isReleaseRoundup)).toBe(true);
    const days = movieCards.slice(0, first).map(card => card.eventDateKey);
    expect(days).toEqual([...days].sort());
  });
});
