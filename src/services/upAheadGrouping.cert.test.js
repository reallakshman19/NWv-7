import { afterEach, describe, expect, it, vi } from 'vitest';
import snapshot from '../../benchmarks/upahead/snapshot-2026-12-22/up_ahead.json';
import labels from '../../benchmarks/upahead/snapshot-2026-12-22/labels.json';
import cases from '../../benchmarks/upahead/duplicate-cases-2026-12-17.json';
import { groupUpAheadListings } from './upAheadGrouping.js';
import { getVisibleUpAheadProjection } from './upAheadProjection.js';
import { sanitizeUpAheadData } from './upAheadService.js';
import { getUpAheadPlannerSuggestions } from './upAheadPlannerSuggestions.js';
import { buildExplicitPlannerSave } from '../utils/plannerIntelligenceBridge.js';
import { announcesRelease } from './upAheadContentRules.js';

const rows = [...snapshot.items, ...snapshot.pendingItems];
const events = rows.filter(row => row.category === 'events');
const settings = { upAhead: { locations: ['Chennai', 'Muscat'] } };
const cardOf = (cards, id) => cards.findIndex(card => (card.groupedListings || [card]).some(row => row.id === id));
afterEach(() => vi.useRealTimers());

describe('one card for one event', () => {
  const cards = groupUpAheadListings(events);
  it.each(labels.sameOccurrence.map(row => [row.reason, row.ids]))('groups %s', (_reason, ids) => {
    expect(new Set(ids.map(id => cardOf(cards, id))).size).toBe(1);
  });
  it.each([...labels.mustStaySeparate, ...labels.notConfirmed].map(row => [row.reason, row.ids]))('keeps apart: %s', (_reason, ids) => {
    const category = rows.find(row => row.id === ids[0]).category;
    const pool = groupUpAheadListings(rows.filter(row => row.category === category));
    expect(new Set(ids.map(id => cardOf(pool, id))).size).toBe(ids.length);
  });
  it('loses no listing, changes no source record and does not depend on order', () => {
    const before = JSON.stringify(events);
    const listed = list => list.flatMap(card => (card.groupedListings || [card]).map(row => row.id)).sort();
    expect(listed(cards)).toEqual(events.map(row => row.id).sort());
    expect(JSON.stringify(events)).toBe(before);
    const reversed = groupUpAheadListings([...events].reverse());
    const shape = list => list.map(card => (card.groupedListings || [card]).map(row => row.id).sort().join()).sort();
    expect(shape(reversed)).toEqual(shape(cards));
  });
  it('handles the cases collected on 17 December', () => {
    for (const same of ['sameArticle', 'sameHeadline', 'sameSession']) expect(groupUpAheadListings(cases[same])).toHaveLength(1);
    expect(groupUpAheadListings(cases.differentWorkshops)).toHaveLength(4);
  });
});

describe('what must not be grouped', () => {
  const base = { category: 'events', city: 'Chennai', eventDateKey: '2027-01-10', eventStartAt: Date.parse('2027-01-10T05:00:00Z'), datePrecision: 'time' };
  const pair = (a, b) => groupUpAheadListings([{ ...base, id: 'a', ...a }, { ...base, id: 'b', ...b }]).length;
  it('separates another time, venue, city, session, level and kind', () => {
    const title = 'Carnatic Violin Masterclass';
    expect(pair({ title }, { title })).toBe(1);
    expect(pair({ title }, { title, eventStartAt: base.eventStartAt + 3_600_000 })).toBe(2);
    expect(pair({ title, venue: 'Hall A' }, { title, venue: 'Music Academy' })).toBe(2);
    expect(pair({ title }, { title, city: 'Muscat' })).toBe(2);
    expect(pair({ title, sessionId: '1' }, { title, sessionId: '2' })).toBe(2);
    expect(pair({ title: `${title} Level 1` }, { title: `${title} Level 2` })).toBe(2);
    expect(pair({ title: 'Drone Pilot Course' }, { title: 'Drone Pilot Bootcamp' })).toBe(2);
  });
  it('does not join two conflicting listings through a vaguer third', () => {
    const title = 'Carnatic Violin Masterclass';
    const listings = [{ venue: 'Hall One' }, {}, { venue: 'Music Academy' }].map((row, i) => ({ ...base, id: `${i}`, title, ...row }));
    expect(groupUpAheadListings(listings)).toHaveLength(2);
  });
  it('groups copies of one notice but never two reports for one day', () => {
    const notice = { category: 'alerts', city: 'Chennai', source: 'LiveChennai', eventDateKey: '2026-12-22' };
    const title = 'Power Shutdown Areas in Chennai - Tuesday (22.12.2026)';
    expect(groupUpAheadListings([{ ...notice, id: '1', title }, { ...notice, id: '2', title, category: 'civic' }])).toHaveLength(1);
    expect(groupUpAheadListings([{ ...notice, id: '1', title: 'Power cut in Puzhal' }, { ...notice, id: '2', title: 'Power cut in T. Nagar' }])).toHaveLength(2);
    expect(groupUpAheadListings([{ ...notice, id: '1', title }, { ...notice, id: '2', title, source: 'The Hindu' }])).toHaveLength(2);
  });
});

describe('a warning issued twice for one day', () => {
  const warning = (id, severity, publishedAt, eventEndAt) => ({ id, occurrenceId: `ndma-sachet:${id}:Chennai`, title: 'Rain warning for Chennai',
    source: 'NDMA SACHET', sourceGroup: 'ndma-sachet', category: 'weather_alerts', city: 'Chennai', region: 'tn', severity,
    datePrecision: 'time', publishedAt, eventStartAt: Date.parse('2026-12-22T06:00:00Z'), eventEndAt, expiryAt: eventEndAt });
  const both = [warning('new', 'Moderate', Date.parse('2026-12-22T07:00:00Z'), Date.parse('2026-12-22T15:00:00Z')),
    warning('old', 'Severe', Date.parse('2026-12-22T06:00:00Z'), Date.parse('2026-12-22T10:00:00Z'))];
  const notice = id => ({ id, title: 'Power shutdown in Adyar', description: 'Power shutdown in Chennai', source: 'The Hindu', category: 'civic',
    city: 'Chennai', eventDateKey: '2026-12-22', date: '2026-12-22', publishedAt: Date.parse('2026-12-22T05:00:00Z'), expiryAt: Date.parse('2026-12-22T18:30:00Z') });
  it('leads with the most severe one and shows one card on every tab', () => {
    vi.useFakeTimers().setSystemTime(Date.parse('2026-12-22T08:00:00Z'));
    expect(groupUpAheadListings(both)).toMatchObject([{ id: 'old', severity: 'Severe', listingCount: 2 }]);
    const view = getVisibleUpAheadProjection({ settings, data: { sections: { weather_alerts: both, civic: [notice('a'), notice('b')] } } });
    for (const list of [view.combinedAlerts, view.suggestedItems]) expect(list.filter(row => /Rain/.test(row.title))).toMatchObject([{ severity: 'Severe' }]);
    for (const list of [view.combinedAlerts, view.civicItems, view.suggestedItems]) expect(list.filter(row => /Power/.test(row.title))).toHaveLength(1);
  });
});

describe('the frozen 22 December feed on the page and in the Planner', () => {
  const open = () => {
    vi.useFakeTimers().setSystemTime(snapshot.generatedAt);
    return sanitizeUpAheadData(snapshot);
  };
  it('accounts for every hidden future item: shown later, too far ahead, or not admitted', () => {
    const data = open();
    const view = getVisibleUpAheadProjection({ data, settings });
    const shown = Object.values(view.laterItems).flat().concat(view.movieCards, view.eventItems)
      .flatMap(card => (card.groupedListings || [card]).map(row => row.canonicalId || row.id));
    const unseen = snapshot.pendingItems.filter(row => !shown.includes(row.id));
    const reasons = unseen.map(row => row.category === 'festivals' ? 'news, not a holiday'
      : row.category === 'movies' && !announcesRelease(row.title) ? 'film news, not a release'
        : row.eventStartAt > snapshot.generatedAt + 90 * 86_400_000 ? 'over 90 days away' : `unexplained: ${row.title}`);
    expect(reasons.filter(reason => reason.startsWith('unexplained'))).toEqual([]);
    expect(view.beyondCounts.events + view.beyondCounts.movies).toBe(reasons.filter(reason => reason.startsWith('over')).length);
    const bookFairs = view.laterItems.events.filter(card => /International Book Fair/.test(card.title));
    expect(bookFairs).toHaveLength(1);
    expect(bookFairs[0].listingCount).toBe(11);
  });
  it('lists no film gossip as a release and every labelled release', () => {
    const news = rows.filter(row => labels.filmNewsNotRelease.ids.includes(row.id));
    const releases = rows.filter(row => labels.filmRelease.ids.includes(row.id));
    expect(news.filter(row => announcesRelease(row.title))).toEqual([]);
    expect(releases.filter(row => !announcesRelease(row.title))).toEqual([]);
    expect(announcesRelease('Toxic trailer to release on December 25')).toBe(false);
  });
  it('offers one Planner idea per event, hides it once any copy is saved, and saves no copies', () => {
    const data = open();
    const ideas = (saved = {}, dismissed = new Set()) => getUpAheadPlannerSuggestions(data, saved, dismissed, settings.upAhead);
    const bio = list => list.filter(row => /Bioinformatics/.test(row.title));
    expect(bio(ideas())).toHaveLength(1);
    const copy = data.timeline.flatMap(day => day.items).filter(row => /Bioinformatics/.test(row.title)).at(-1);
    const payload = buildExplicitPlannerSave({ ...copy, groupedListings: [copy], listingCount: 1, listingSourceCount: 1 });
    expect(payload).not.toHaveProperty('groupedListings');
    expect(bio(ideas({ [payload.planDate]: [payload] }))).toHaveLength(0);
    expect(bio(ideas({}, new Set([payload.occurrenceKey])))).toHaveLength(0);
  });
});
