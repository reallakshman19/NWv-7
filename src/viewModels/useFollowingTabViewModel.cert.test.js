import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import {
  articleMatchesTopic, projectFollowing, normalizeFollowingFeed, followingWindowMs,
  topicSignature, writeFollowingCache, readFollowingCache,
} from '../services/followingDesk.js';

const now = Date.parse('2026-12-05T15:00:00Z');
const DAY = 86_400_000;
const topic = { id: 't', query: 'Tamil Nadu OR தமிழ்நாடு', options: { timeRange: '7d' } };
const story = (title, url, age = DAY) => ({ title, url, publishedAt: now - age });

describe('Following projection and retention', () => {
  it('takes canonical state from TopicProvider without starting another dataset refresh', () => {
    const source = fs.readFileSync(new URL('./useFollowingTabViewModel.js', import.meta.url), 'utf8');
    expect(source).toContain('useTopics()');
    expect(source).not.toContain('useDataset');
  });

  it('matches Unicode text and excludes unrelated, undated and future rows', () => {
    expect(articleMatchesTopic({ title: 'சென்னை: தமிழ்நாடு மழை' }, topic)).toBe(true);
    expect(articleMatchesTopic({ title: 'Rain in Tamil country' }, topic)).toBe(false);
    const local = { world: [
      story('Tamil Nadu schools', 'https://example.com/a'),
      story('தமிழ்நாடு மழை', 'https://example.com/b'),
      story('Tamil Nadu distant', 'https://example.com/c', 8 * DAY),
      story('Tamil Nadu next month', 'https://example.com/d', -DAY),
      story('Tamil Nadu no time', 'https://example.com/e', NaN),
      story('Tamil Nadu unsafe url', 'javascript:alert(1)'),
    ] };
    expect(projectFollowing([topic], local, {}, now).updates.map(item => item.title))
      .toEqual(['Tamil Nadu schools', 'தமிழ்நாடு மழை']);
  });

  it('filters each topic by its own window and groups duplicate URLs/titles', () => {
    const other = { id: 'n', query: 'Tamil Nadu schools', options: { timeRange: '30d' } };
    const local = { world: [
      story('Tamil Nadu schools open', 'https://example.com/a?utm_source=mock'),
      story('Tamil Nadu schools open', 'https://another.example/same'),
      story('Tamil Nadu schools older', 'https://example.com/older', 15 * DAY),
    ] };
    const result = projectFollowing([topic, other], local, {}, now);
    expect(result.topicNews.t).toHaveLength(1);
    expect(result.topicNews.n).toHaveLength(2);
    expect(result.updates[0].topicIds).toEqual(['n', 't']);
    expect(result.updates[0].storyAliases).toContain('url:https://example.com/a');
    expect(followingWindowMs('1h')).toBe(DAY / 24);
  });

  it('preserves source provenance and original dates across reload, and ignores removed or changed topics', () => {
    const entries = new Map();
    const store = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
    const rows = projectFollowing([topic], { frontPage: [story('Tamil Nadu headline', 'https://example.com/a')] }, {}, now).updates;
    const remote = normalizeFollowingFeed([story('Other headline', 'https://example.com/b', 2 * DAY)], topic, now);
    writeFollowingCache(store, { t: { signature: topicSignature(topic), checkedAt: now, articles: [...rows, ...remote] } });
    const restored = readFollowingCache(store, [topic], now);
    expect(restored.t.articles.map(({ publishedAt, provenance }) => [publishedAt, provenance]))
      .toEqual([[now - DAY, 'retained-local'], [now - 2 * DAY, 'remote']]);
    expect(projectFollowing([topic], {}, restored, now).updates.map(item => item.provenance))
      .toEqual(['retained-local', 'remote']);
    expect(readFollowingCache(store, [], now)).toEqual({});
    expect(readFollowingCache(store, [{ ...topic, query: 'Muscat' }], now)).toEqual({});
    expect(readFollowingCache(store, [topic], now + 9 * DAY)).toEqual({});
  });
});
