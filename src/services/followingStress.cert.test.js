import { describe, expect, it } from 'vitest';
import { projectFollowing, readFollowingCache, topicSignature, writeFollowingCache } from './followingDesk.js';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-05T04:00:00Z');
const story = (slug, title, hours = 1, overrides = {}) => ({
  title, url: `https://example.test/${slug}`, publishedAt: NOW - hours * HOUR,
  source: 'Synthetic fixture', ...overrides,
});
const noise = Array.from({ length: 240 }, (_, index) => story('noise-' + index, 'Unrelated regional briefing ' + index, 1 + index / 100));
const topic = (id, query, timeRange) => ({ id, name: query, query, options: { timeRange } });
const headlines = (data, id) => data.topicNews[id].map(row => row.title);

describe('Following topic stress regressions (synthetic stories, not live news)', () => {
  it('Delimitation finds English and Tamil, excludes stale/future rows, and deduplicates across sections', () => {
    const t = topic('delim', 'delimitation', '7d');
    const english = story('delim', 'Delimitation consultation');
    const tamil = story('tamil-delim', 'தொகுதி மறுவரையறை குறித்து ஆலோசனை', 8);
    const data = projectFollowing([t], {
      india: [...noise, english, story('future', 'Future delimitation story', -1)],
      local: [tamil, { ...english, url: english.url + '?utm_source=test' },
        story('stale', 'Old delimitation item', 169)],
    }, {}, NOW);
    expect(headlines(data, t.id)).toEqual([english.title, tamil.title]);
    expect(data.updates).toHaveLength(2);
  });

  it('Iran war requires both concepts, keeps a 24h horizon, and does not match territorial substrings', () => {
    const t = topic('iran', 'Iran war', '24h');
    const positive = story('iran-war', 'War analysis: Iranian diplomacy');
    const data = projectFollowing([t], { world: [
      ...noise, positive, story('nonwar', 'Iran cinema festival'), story('other-war', 'War history lecture'),
      story('false-prefix', 'Iranology and war literature'), story('too-old', 'Iran war timeline', 25),
      story('undated', 'Iran war briefing', 1, { publishedAtSource: 'missing' }),
    ] }, {}, NOW);
    expect(headlines(data, t.id)).toEqual([positive.title]);
  });

  it('Rajini matches full-name and Tamil aliases and preserves dated results on source failure and reload', () => {
    const t = topic('rajini', 'Rajini', '7d');
    const local = projectFollowing([t], { entertainment: [
      ...noise, story('full-name', 'Rajinikanth film archive', 6),
      story('tamil-name', 'ரஜினிகாந்த் திரைப்பட விழா', 7),
      story('unrelated', 'Rajinigan Festival'), story('expired', 'Rajini retrospective', 180),
    ] }, {}, NOW);
    expect(headlines(local, t.id)).toEqual(['Rajinikanth film archive', 'ரஜினிகாந்த் திரைப்பட விழா']);
    const storage = {
      getItem: () => storage.raw,
      setItem: (_, value) => { storage.raw = value; },
    };
    writeFollowingCache(storage, { [t.id]: { signature: topicSignature(t), articles: local.topicNews[t.id], checkedAt: NOW } });
    const offline = projectFollowing([t], {}, readFollowingCache(storage, [t], NOW + HOUR), NOW + HOUR);
    expect(offline.topicNews[t.id].map(({ title, publishedAt }) => [title, publishedAt]))
      .toEqual(local.topicNews[t.id].map(({ title, publishedAt }) => [title, publishedAt]));
    expect(offline.topicNews[t.id].every(row => row.provenance === 'retained-local')).toBe(true);
    expect(readFollowingCache(storage, [], NOW + HOUR)).toEqual({});
  });
});
