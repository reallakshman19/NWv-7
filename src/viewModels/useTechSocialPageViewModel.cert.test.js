import { describe, expect, it } from 'vitest';
import { __techSocialPageViewModelInternalsForTest } from './useTechSocialPageViewModel.js';

const {
  mergeBuzzDisplayData,
  combineBuzzSectionItems,
  projectBuzzDatasetToNewsData,
  projectTechnologyStories,
  projectAiInnovationStories,
  classifyEntertainmentRegion,
  projectEntertainmentStories,
  normalizeBuzzCachePayload,
  mergeBuzzCachedStories,
  isCacheStoryUnexpired,
  filterOldNews,
  isBuzzStoryStillActionable,
} = __techSocialPageViewModelInternalsForTest;

describe('Buzz Hub retained display continuity', () => {
  it('does not let nonempty live NewsContext hide eligible rolling Entertainment', () => {
    const current = Date.now();
    const merged = combineBuzzSectionItems(
      [{ id: 'fresh', title: 'Fresh', publishedAt: current }],
      [],
      [{ id: 'rolling', title: 'Vijay Tamil film', publishedAt: current - 80 * 3600000,
        _buzzRetained: true, buzzSection: 'entertainment',
        retention: { displayUntil: current + 6 * 3600000 } }],
    );
    expect(merged.map(item => item.id)).toEqual(['rolling', 'fresh']);
    const same = combineBuzzSectionItems(
      [{ id: 'rolling', title: 'Unverified copy', publishedAt: current }],
      [],
      merged,
    );
    expect(same).toHaveLength(2);
    expect(same[0]._buzzRetained).toBe(true);
  });

  it('retains publisher-dated extended stories until display expiry', () => {
    const current = Date.now();
    const article = {
      id: 'rolling', title: 'Vijay Tamil cinema release',
      publishedAt: current - 80 * 3600000,
      _buzzRetained: true, buzzSection: 'entertainment',
      retention: { displayUntil: current + 5 * 3600000 },
    };
    const projected = projectEntertainmentStories({ entertainment: [article] }, 72);
    expect(projected.map(item => item.id)).toContain('rolling');
    const gone = projectEntertainmentStories({ entertainment: [{
      ...article, retention: { displayUntil: current - 1 },
    }] }, 72);
    expect(gone).toHaveLength(0);
  });

  it('keeps unclassified verified Entertainment on honest Latest tab', () => {
    const result = projectEntertainmentStories({ entertainment: [
      { id: 'other', title: 'Industry production update',
        publishedAt: Date.now(), _buzzRetained: true, buzzSection: 'entertainment',
        retention: { displayUntil: Date.now() + 3600000 } },
      { id: 'untrusted', title: 'Political headline', publishedAt: Date.now() },
    ] });
    expect(result.map(item => [item.id, item.region])).toEqual([['other', 'other']]);
  });

  it('never resurrects expired unrelated old news as a raw fallback', () => {
    const result = projectEntertainmentStories({ entertainment: [
      { title: 'Vijay speaks on Tamil cinema', publishedAt: Date.now() - 200 * 3600000 },
    ] });
    expect(result).toHaveLength(0);
  });
});

describe('TechSocial page Buzz dataset fallback', () => {
  it('projects Buzz dataset tech and AI cards into legacy page news shape', () => {
    const result = projectBuzzDatasetToNewsData({
      techCards: [{ id: 'tech-1', title: 'Startup funding round' }],
      aiCards: [{ id: 'ai-1', title: 'OpenAI model update' }],
      sourceSections: {
        technology: [{ id: 'tech-2', title: 'Chip startup ships accelerator' }],
      },
    });

    expect(result.technology.map(item => item.id)).toEqual(['tech-1', 'ai-1', 'tech-2']);
  });

  it('uses adapter technology only when legacy NewsContext technology is empty', () => {
    const result = mergeBuzzDisplayData(
      { technology: [], entertainment: [{ id: 'legacy-ent' }] },
      { technology: [{ id: 'adapter-tech' }], entertainment: [{ id: 'adapter-ent' }] }
    );

    expect(result.technology.map(item => item.id)).toEqual(['adapter-tech']);
    expect(result.entertainment.map(item => item.id)).toEqual(['legacy-ent']);
  });

  it('gives an AI story one home instead of listing it under Tech as well', () => {
    const displayData = {
      technology: [
        { id: '1', title: 'OpenAI releases startup tools', publishedAt: Date.now() },
      ],
    };

    expect(projectTechnologyStories(displayData, 72)).toHaveLength(0);
    expect(projectAiInnovationStories(displayData, 72)).toHaveLength(1);
  });

  it('does not route generic India or city stories into entertainment language tabs', () => {
    expect(classifyEntertainmentRegion({
      title: 'Siddaramaiah meets Congress high command',
      source: 'India News',
    })).toBeNull();

    expect(classifyEntertainmentRegion({
      title: 'Chennai traffic diversion announced',
      source: 'Local Desk',
    })).toBeNull();
  });

  it('does not let explicit feed regions override story text signals', () => {
    expect(classifyEntertainmentRegion({
      title: 'Bollywood title inside a Tamil entertainment feed',
      region: 'tamil',
    })).toBe('hindi');
  });

  it('filters unclassified entertainment rows out of visible tab data', () => {
    const stories = projectEntertainmentStories({
      entertainment: [
        { id: 'politics', title: 'UN-honoured TN farmer story', source: 'India News', publishedAt: Date.now() },
        { id: 'ott', title: 'Netflix releases new limited series', publishedAt: Date.now() },
      ],
    });

    expect(stories.map(item => item.id)).toEqual(['ott']);
  });
});

describe('Buzz cache honors individual story expiry instead of an 8h blanket TTL', () => {
  const H = 3600000;
  const now = Date.now();
  const oldButValid = { id: 'yesterday', title: 'Yesterday Tamil cinema',
    publishedAt: now - 20 * H };
  const expired = { id: 'expired', title: 'Old Tamil movie',
    publishedAt: now - 74 * H };

  it('restores yesterday stories from a ten-hour-old cache', () => {
    const old = { timestamp: now - 10 * H,
      data: { entertainment: [oldButValid, expired] } };
    const cache = normalizeBuzzCachePayload(old, 72, now);
    expect(cache?.data.entertainment.map(row => row.id)).toEqual(['yesterday']);
  });

  it('preserves individually eligible stories alongside a newer incoming batch', () => {
    const today = { id: 'today', title: 'Current Hindi film', publishedAt: now - H };
    const merged = mergeBuzzCachedStories([today], [oldButValid, expired], 72, now);
    expect(new Set(merged.map(x => x.id))).toEqual(new Set(['today', 'yesterday']));
  });

  it('uses verified rolling displayUntil, not cache save time', () => {
    const retained = { id: 'retained', title: 'Hollywood story',
      publishedAt: now - 85 * H, _buzzRetained: true, buzzSection: 'entertainment',
      retention: { displayUntil: now + 6 * H } };
    expect(isCacheStoryUnexpired(retained, 72, now)).toBe(true);
    expect(isCacheStoryUnexpired({ ...retained,
      retention: { displayUntil: now - 1 } }, 72, now)).toBe(false);
    expect(isCacheStoryUnexpired({ id: 'clockless', title: 'Unknown' }, 72, now)).toBe(false);
  });

  it('rejects a fully expired old cache rather than reviving yesterday via savedAt', () => {
    expect(normalizeBuzzCachePayload({ timestamp: now - H,
      data: { entertainment: [expired] } }, 72, now)).toBeNull();
  });
});

describe('Post-merge final Buzz display expiry regression (#186 self-audit)', () => {
  const H = 3_600_000;

  it('hides a recent publisher-expired story in all untrusted live projections', () => {
    const now = Date.now();
    const recent = { id: 'expired-publisher', title: 'Vijay Tamil movie',
      publishedAt: now - 2 * H, expiryAt: now - H };
    const valid = { id: 'valid', title: 'Netflix OTT film',
      publishedAt: now - 2 * H, expiryAt: now + H };
    expect(filterOldNews([recent, valid]).map(item => item.id)).toEqual(['valid']);
    expect(projectEntertainmentStories({ entertainment: [recent, valid] })
      .map(item => item.id)).toEqual(['valid']);
    expect(projectTechnologyStories({ technology: [recent, valid] })
      .map(item => item.id)).toEqual(['valid']);
    expect(isBuzzStoryStillActionable(recent, now)).toBe(false);
  });

  it('does not let a stale retained displayUntil override an explicit expiry', () => {
    const now = Date.now();
    const retained = { id: 'publisher-expired-rolling', title: 'Hollywood cinema update',
      publishedAt: now - 80 * H, expiryAt: now - H,
      _buzzRetained: true, buzzSection: 'entertainment',
      retention: { displayUntil: now + H } };
    expect(filterOldNews([retained])).toHaveLength(0);
    expect(isCacheStoryUnexpired(retained, 72, now)).toBe(false);
    expect(normalizeBuzzCachePayload({ timestamp: now - 12 * H,
      data: { entertainment: [retained] } }, 72, now)).toBeNull();
    expect(mergeBuzzCachedStories([retained], [], 72, now)).toHaveLength(0);
  });

  it('parses expiresAt string dates and fails closed on malformed explicit expiry', () => {
    const now = Date.now();
    const recent = { title: 'Vijay Tamil film', publishedAt: now - H };
    expect(filterOldNews([{ ...recent,
      expiresAt: new Date(now - 5 * 60_000).toISOString() }])).toHaveLength(0);
    expect(filterOldNews([{ ...recent,
      expiresAt: 'invalid-publisher-clock' }])).toHaveLength(0);
    expect(filterOldNews([{ ...recent,
      expiresAt: new Date(now + H).toISOString() }])).toHaveLength(1);
    expect(filterOldNews([{ ...recent, status: 'canceled' }])).toHaveLength(0);
    // Both fields may be present in mixed legacy/provider projections.
    expect(filterOldNews([{ ...recent, expiryAt: '',
      expiresAt: new Date(now - H).toISOString() }])).toHaveLength(0);
    expect(filterOldNews([{ ...recent, expiryAt: now + H,
      expiresAt: now - H }])).toHaveLength(0);
  });
});

it('keeps mixed Buzz content readable without claiming unobserved freshness or SLO',()=>{
 const data={technology:[{title:'Visible'}]};
 const source={ok:true,source:'snapshot',freshness:'fresh',producerTimestamp:123,slo:{passed:true,score:100}};
 expect(__techSocialPageViewModelInternalsForTest.makeBuzzDisplayEnvelope(source,data,true,true)).toMatchObject({ok:true,source:'unknown',freshness:'unknown',producerTimestamp:null,slo:{passed:null,score:null},data});
 expect(__techSocialPageViewModelInternalsForTest.makeBuzzDisplayEnvelope(source,data,true,false)).toMatchObject({source:'snapshot',freshness:'fresh'});
 expect(__techSocialPageViewModelInternalsForTest.makeBuzzDisplayEnvelope(null,data,false,true)).toBeNull();
});

describe('Buzz exact article identity', () => {
  const samePublishedAt = Date.now();
  const article = (id, url, extra = {}) => ({
    id, url, title: 'OpenAI announces Netflix adaptation', publishedAt: samePublishedAt, ...extra,
  });
  it('collapses a canonical copy despite a different ID and preserves the retained source object', () => {
    const rolling = article('retained', 'https://www.news.example/story/amp?utm_campaign=rolling', { _buzzRetained:true });
    const incoming = article('live', 'https://news.example/story');
    expect(combineBuzzSectionItems([incoming], [], [rolling])).toEqual([rolling]);
  });
  it('retains distinct semantic queries and opaque paths despite a shared generated ID', () => {
    const rows = ['https://news.example/story?v=1', 'https://news.example/story?v=2', 'https://news.example/Story']
      .map(url => article('colliding-id', url));
    const actual = combineBuzzSectionItems(rows, [], []);
    expect(actual).toEqual(rows);
  });
  it('does not collapse near lookalikes or explicit article revisions', () => {
    const rows = [
      article('one', 'https://first.example/story', { contentHash:'first-version' }),
      article('two', 'https://first.example/story', { contentHash:'second-version' }),
      article('three', 'https://second.example/story'),
    ];
    expect(combineBuzzSectionItems(rows, [], [])).toEqual(rows);
  });
  it('applies exact suppression after admission in Tech, AI and Entertainment', () => {
    const rows = [
      article('one', 'https://news.example/story'),
      article('two', 'https://news.example/story?utm_source=feed'),
      article('distinct', 'https://news.example/story?v=2'),
    ];
    const plain = rows.map(row => ({ ...row, title: 'Chipmaker opens new factory' }));
    expect(projectTechnologyStories({ technology:plain }).map(r => r.id)).toEqual(['one','distinct']);
    expect(projectAiInnovationStories({ technology:rows }).map(r => r.id)).toEqual(['one','distinct']);
    expect(projectEntertainmentStories({ entertainment:rows }).map(r => r.id)).toEqual(['one','distinct']);
  });
});
