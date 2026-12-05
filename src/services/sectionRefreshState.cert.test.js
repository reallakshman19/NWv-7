import { describe, expect, it } from 'vitest';
import { readSectionReloadCache, reconcileSectionRefresh, SECTION_RELOAD_CACHE_KEY, writeSectionReloadCache } from './sectionRefreshState.js';

const now = 1000;
const prior = {
  world: [{ id: 'world-original', expires: 1400 }],
  frontPage: [{ id: 'lead-original', expires: 1200 }],
  local: [{ id: 'older-local', expires: 950 }],
};
const status = {
  world: { lastSuccessAt: 800 },
  frontPage: { lastSuccessAt: 850 },
  local: { lastSuccessAt: 900 },
};
const reconcile = (incoming, overrides = {}) => reconcileSectionRefresh(prior, incoming, {
  laneIds: ['world', 'frontPage', 'local', 'india'],
  observed: new Set(['world', 'frontPage', 'local', 'india']),
  failureFor: lane => lane === 'world' ? 'world_timeout' : null,
  isRetainable: (row, lane, checkedAt) => row.expires > checkedAt,
  previousStatus: status, now, ...overrides,
});

describe('Sections retains individual eligible lanes without marking them fresh', () => {
  it('keeps World and Top Stories during a partial failure while updating India', () => {
    const result = reconcile({ world: [], frontPage: [], local: [], india: [{ id: 'fresh-india' }] });
    expect(result.news).toEqual({ world: prior.world, frontPage: prior.frontPage, local: [], india: [{ id: 'fresh-india' }] });
    expect(result.status.world).toEqual({ state: 'retained', checkedAt: now, lastSuccessAt: 800, reason: 'world_timeout' });
    expect(result.status.frontPage.lastSuccessAt).toBe(850);
    expect(result.status.local.state).toBe('unavailable');
    expect(result.status.india.lastSuccessAt).toBe(now);
  });

  it('does not resurrect disabled lanes, and classifies an identical successful result as unchanged', () => {
    const result = reconcile({ world: prior.world, local: prior.local }, {
      failureFor: () => null, observed: new Set(['world']),
    });
    expect(result.news).toEqual({ world: prior.world });
    expect(result.status.world).toEqual({ state: 'unchanged', checkedAt: now, lastSuccessAt: now });
    expect(result.status.local).toBeUndefined();
  });

  it('can show an upstream stale snapshot without assigning a first success timestamp', () => {
    const result = reconcile({ india: [{ id: 'fallback', expires: 1500 }] }, {
      failureFor: () => 'snapshot_stale',
    });
    expect(result.news.india[0].id).toBe('fallback');
    expect(result.status.india).toEqual({ state: 'retained', checkedAt: now, lastSuccessAt: null, reason: 'snapshot_stale' });
  });
});


it('reloads only recent eligible stories for the same preferences, as retained rather than fresh', () => {
  const entries = new Map();
  const storage = { setItem: entries.set.bind(entries), getItem: entries.get.bind(entries) };
  const preference = 'https://example.com/feed?token=private';
  writeSectionReloadCache(storage, preference, { world: [
    { id: 'one', title: 'One', expiresAt: 1200 },
    { id: 'old', title: 'Old', expiresAt: 900 },
  ] }, status, now);
  const options = { laneIds: ['world'], isRetainable: row => row.expiresAt > now, now };
  expect(entries.get(SECTION_RELOAD_CACHE_KEY)).not.toContain('token=private');
  expect(readSectionReloadCache(storage, 'different', options)).toBeNull();
  expect(readSectionReloadCache(storage, preference, { ...options, now: now + 1_800_000 })).toBeNull();
  const restored = readSectionReloadCache(storage, preference, options);
  expect(restored.news.world.map(row => row.id)).toEqual(['one']);
  expect(restored.status.world).toMatchObject({ state: 'retained', checkedAt: null, lastSuccessAt: 800 });
});
