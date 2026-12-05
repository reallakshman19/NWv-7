import { describe, expect, it } from 'vitest';
import { claimFollowingNotices, mergeFollowingLedger, planFollowingNotices, readFollowingNotices } from './followingWatch.js';

const base = Date.parse('2026-12-05T04:00:00Z');
const H = 3_600_000;
const t = { id: 'delim', name: 'delimitation', options: { timeRange: '24h' } };
const u = { id: 'india', name: 'india', options: { timeRange: '7d' } };
function story(id, at, title = id) {
  return { title, url: 'https://example.test/' + id, publishedAt: at, topicIds: [t.id, u.id] };
}
function memoryStorage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

describe('Following subscription lifecycle', () => {
  it('accumulates real dated matches over changing snapshots and drops them on expiry or unfollow', () => {
    const first = story('first', base - H);
    const next = story('next', base + H);
    const initial = mergeFollowingLedger([t], {}, { delim: [first] }, base);
    const later = mergeFollowingLedger([t], initial, { delim: [next] }, base + H);
    expect(later.delim.articles.map(row => row.title)).toEqual(['next', 'first']);
    expect(mergeFollowingLedger([t], later, {}, base + 23.5 * H).delim.articles.map(row => row.title)).toEqual(['next']);
    expect(mergeFollowingLedger([], later, {}, base + 2 * H)).toEqual({});
  });

  it('does not ring for the enrollment backlog, then emits one update across two topics', () => {
    const initial = planFollowingNotices({ topics: {}, seen: [] }, [t, u], [story('backlog', base - H)], base);
    expect(initial.fresh).toEqual([]);
    const incoming = story('after-follow', base + H);
    const newer = planFollowingNotices(initial.book, [t, u], [incoming], base + 2 * H);
    expect(newer.fresh.map(row => row.title)).toEqual(['after-follow']);
    const reappears = planFollowingNotices(newer.book, [t, u], [{ ...incoming, title: 'Updated headline' }], base + 3 * H);
    expect(reappears.fresh).toEqual([]);
    expect(planFollowingNotices(reappears.book, [], [story('later', base + 4 * H)], base + 5 * H).fresh).toEqual([]);
  });

  it('shares a durable seen ledger with another tab or reload while preserving a distinct later update', () => {
    const storage = memoryStorage();
    const empty = readFollowingNotices(null);
    claimFollowingNotices(storage, empty, [t], [], base);
    const first = story('day-one', base + H, 'Delimitation briefing');
    expect(claimFollowingNotices(storage, empty, [t], [first], base + 2 * H).fresh).toHaveLength(1);
    expect(claimFollowingNotices(storage, empty, [t], [first], base + 4 * H).fresh).toHaveLength(0);
    const separate = story('day-three', base + 49 * H, 'Delimitation briefing');
    expect(claimFollowingNotices(storage, empty, [t], [separate], base + 50 * H).fresh).toEqual([separate]);
  });

  it('learns app dedup aliases so another publisher does not repeat an alert after reload', () => {
    const storage = memoryStorage();
    const empty = readFollowingNotices(null);
    const matchByCanonicalUrl = (left, right) => left.url === right.url;
    claimFollowingNotices(storage, empty, [t], [], base, matchByCanonicalUrl);
    const prior = story('first-publisher', base + H, 'Delimitation briefing published');
    expect(claimFollowingNotices(storage, empty, [t], [prior], base + 2 * H, matchByCanonicalUrl).fresh).toHaveLength(1);
    const repeated = { ...story('second-publisher', base + H, 'Briefing on delimitation published'),
      storyAliases: ['url:' + prior.url] };
    expect(claimFollowingNotices(storage, empty, [t], [repeated], base + 3 * H, matchByCanonicalUrl).fresh).toHaveLength(0);
    const separate = story('third-publisher', base + 4 * H, 'Delimitation vote outcome');
    expect(claimFollowingNotices(storage, empty, [t], [separate], base + 5 * H, matchByCanonicalUrl).fresh).toHaveLength(1);
  });
});
