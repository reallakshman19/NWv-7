import { describe, expect, it } from 'vitest';
import { normalizeFollowingFeed, projectFollowing, readFollowingCache, sameFollowingStory, topicSignature, writeFollowingCache } from './followingDesk.js';

const now = Date.parse('2026-12-05T15:00:00Z');
const HOUR = 3_600_000;
const topics = [
  { id: 'election', query: 'election', options: { timeRange: '30d' } },
  { id: 'chennai', query: 'Chennai', options: { timeRange: '30d' } }
];
function story(title, url, hours = 1, other = {}) {
  return { title, url, publishedAt: now - HOUR * hours, ...other };
}

describe('Following conservative story identity', () => {
  it('collapses AMP, tracking and Google wrapper URLs across topics while preserving both matched phrases', () => {
    const first = story('Chennai announces constituency boundaries after statewide election review',
      'https://www.pub.example/story/amp?utm_source=social&fbclid=123', 3);
    const otherUrl = 'https://pub.example/story?mc_cid=123';
    const second = story('State election panel announces new boundaries for city',
      'https://news.google.com/rss/articles/abc?url=' + encodeURIComponent(otherUrl), 1);
    const result = projectFollowing(topics, { chennai: [first], world: [second] }, {}, now);
    expect(result.updates).toHaveLength(1);
    expect(result.updates[0]).toMatchObject({
      storyKey: 'url:https://pub.example/story',
      storyAliases: ['url:https://pub.example/story'],
      topicIds: ['chennai', 'election'],
      storyStartedAt: first.publishedAt,
    });
    expect(result.topicNews.chennai[0].storyKey).toBe(result.topicNews.election[0].storyKey);
  });

  it('finds close syndicated headline variants and exposes both aliases in stable order', () => {
    const a = story('Election panel publishes draft Chennai constituency boundaries',
      'https://alpha.example/one', 5);
    const b = story('Election panel publishes draft Chennai constituency boundaries today',
      'https://beta.example/two', 2);
    expect(sameFollowingStory(a, b)).toBe(true);
    const result = projectFollowing(topics, { frontPage: [a, b] }, {}, now);
    const reverse = projectFollowing([...topics].reverse(), { frontPage: [b, a] }, {}, now);
    expect(result.updates).toHaveLength(1);
    expect(result.updates[0]).toMatchObject({
      storyKey: 'url:https://alpha.example/one',
      storyAliases: ['url:https://alpha.example/one', 'url:https://beta.example/two'],
      topicIds: ['chennai', 'election'],
      storyStartedAt: a.publishedAt,
    });
    expect(reverse.updates).toEqual(result.updates);
  });

  it.each([
    ['repeated headline days later', 'Chennai court grants hearing in statewide election petition', 'Chennai court grants hearing in statewide election petition', 75, 1],
    ['opposite result', 'Chennai court grants hearing in statewide election petition', 'Chennai court denies hearing in statewide election petition', 4, 1],
    ['different figure', 'Election panel publishes 14 draft Chennai constituency boundaries', 'Election panel publishes 18 draft Chennai constituency boundaries', 4, 1],
    ['negation', 'Election panel says Chennai constituency boundaries will change', 'Election panel says Chennai constituency boundaries will not change', 4, 1],
  ])('does not suppress a later independent story: %s', (_, lt, rt, la, ra) => {
    const a = story(lt, 'https://alpha.example/one', la), b = story(rt, 'https://beta.example/two', ra);
    expect(sameFollowingStory(a, b)).toBe(false);
    expect(projectFollowing(topics, { world: [a, b] }, {}, now).updates).toHaveLength(2);
  });

  it('honors shared semantic-query, opaque path case, and explicit event-date conflicts', () => {
    const title = 'Chennai election panel publishes revised constituency boundaries';
    const a = story(title, 'https://paper.example/Search?id=7', 2);
    expect(sameFollowingStory(a, story(title, 'https://paper.example/Search?id=8'))).toBe(false);
    expect(sameFollowingStory(a, story(title, 'https://paper.example/search?id=7'))).toBe(false);
    expect(sameFollowingStory(
      { ...a, eventDate: '2026-12-01' },
      story(title, 'https://paper.example/independent', 1, { eventDate: '2026-12-03' }),
    )).toBe(false);
  });

  it('does not permit a third headline to bridge two contradictory event facts', () => {
    const title = 'Chennai election panel publishes draft assembly constituency boundary proposals';
    const a = story(title.replace('draft', '4 draft'), 'https://example.com/a', 3);
    const b = story(title, 'https://example.org/b', 2);
    const c = story(title.replace('draft', '5 draft'), 'https://example.net/c', 1);
    expect(sameFollowingStory(a, b)).toBe(true);
    expect(sameFollowingStory(b, c)).toBe(true);
    expect(sameFollowingStory(a, c)).toBe(false);
    const result = projectFollowing(topics, { world: [c, b, a] }, {}, now);
    expect(result.updates).toHaveLength(2);
    expect(result.updates.some(row =>
      row.storyAliases.includes('url:https://example.com/a') && row.storyAliases.includes('url:https://example.net/c')
    )).toBe(false);
  });

  it('preserves the cluster anchor and aliases through a cached reload even when the display link differed', () => {
    const topic = topics[0];
    const a = story('Chennai election panel publishes revised constituency boundaries', 'https://alpha.example/a', 4);
    const b = story('Chennai election panel publishes revised constituency boundaries', 'https://beta.example/b', 2);
    const retained = { election: { signature: topicSignature(topic), articles: normalizeFollowingFeed([a], topic, now) } };
    const projected = projectFollowing([topic], { world: [b] }, retained, now);
    expect(projected.updates[0].url).toBe('https://beta.example/b');
    expect(projected.updates[0].storyKey).toBe('url:https://alpha.example/a');
    const memory = new Map();
    const storage = { getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value) };
    writeFollowingCache(storage, { election: { signature: topicSignature(topic), checkedAt: now, articles: projected.updates } });
    const reopened = projectFollowing([topic], {}, readFollowingCache(storage, [topic], now), now);
    expect(reopened.updates[0]).toMatchObject({
      storyKey: 'url:https://alpha.example/a', storyStartedAt: a.publishedAt,
      storyAliases: ['url:https://alpha.example/a', 'url:https://beta.example/b'],
    });
  });

  it('keeps conflicting factual evidence across a cached representative rotation', () => {
    const topic = topics[0];
    const title = 'Chennai election panel publishes draft assembly constituency boundary proposals';
    const a = story(title.replace('draft', '4 draft'), 'https://example.com/a', 3);
    const b = story(title, 'https://example.org/b', 2);
    const c = story(title.replace('draft', '5 draft'), 'https://example.net/c', 1);
    const retained = { election: { signature: topicSignature(topic), articles: normalizeFollowingFeed([a], topic, now) } };
    const projected = projectFollowing([topic], { world: [b] }, retained, now);
    expect(projected.updates[0].title).toBe(title);
    expect(projected.updates[0].storyFactTitles).toContain(a.title);
    expect(sameFollowingStory(projected.updates[0], c)).toBe(false);
    const saved = { election: { signature: topicSignature(topic), articles: projected.updates } };
    expect(projectFollowing([topic], { world: [c] }, saved, now).updates).toHaveLength(2);
  });

  it('retains a publication in the narrower topic window without losing the evergreen identity', () => {
    const [wide] = topics;
    const narrow = { ...topics[1], options: { timeRange: '24h' } };
    const title = 'Chennai election panel publishes revised constituency boundaries';
    const a = story(title, 'https://alpha.example/a', 27);
    const b = story(title, 'https://beta.example/b', 1);
    const result = projectFollowing([wide, narrow], { world: [a, b] }, {}, now);
    expect(result.updates).toHaveLength(1);
    expect(result.topicNews.chennai[0]).toMatchObject({ url: b.url, publishedAt: b.publishedAt });
  });
});
