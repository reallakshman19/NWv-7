// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMMODITIES_CACHE_KEY,
  TROY_OZ_GRAMS,
  commoditiesStore,
  convertUsdPerOzToInr,
  fetchMetalSpotQuote,
  projectMetalDisplay,
} from './commoditiesClient.js';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import { healthStore } from '../health/healthStore.js';

describe('commoditiesClient (Gold API XAU/XAG + INR conversion)', () => {
  beforeEach(() => {
    localStorage.clear();
    healthStore.refresh();
    commoditiesStore.resetForTest?.();
    commoditiesStore.init();
  });

  it('downgrades a loaded quote without another provider call, and expires the retained value', () => {
    const t = Date.now();
    const entry = { status: 'ready', value: { collectedMs: t, price: 2000 }, cadence: CADENCE_TYPES.LIVE };
    expect(projectMetalDisplay(entry, t + 119_999).cadence).toBe(CADENCE_TYPES.LIVE);
    expect(projectMetalDisplay(entry, t, false).cadence).toBe(CADENCE_TYPES.LAST_TRADED);
    expect(projectMetalDisplay(entry, t + 120_000).cadence).toBe(CADENCE_TYPES.LAST_TRADED);
    expect(projectMetalDisplay(entry, t + 72 * 60 * 60 * 1000)).toMatchObject({
      value: null, cadence: CADENCE_TYPES.UNAVAILABLE,
    });
    expect(entry.cadence).toBe(CADENCE_TYPES.LIVE);
  });

  it('converts USD/oz accurately to Indian Gold 10g and Silver 1kg units', () => {
    const gold10g = convertUsdPerOzToInr('XAU', 2600, 84.5);
    expect(gold10g).toBeCloseTo((2600 * 84.5 / TROY_OZ_GRAMS) * 10, 4);

    const silver1kg = convertUsdPerOzToInr('XAG', 31.1034768, 84.5);
    expect(silver1kg).toBeCloseTo(31.1034768 * 84.5 / TROY_OZ_GRAMS * 1000, 4);
    expect(convertUsdPerOzToInr('UNKNOWN', 100, 84)).toBeNull();
  });

  it('fetches live XAU/USD from api.gold-api.com and persists local cache on store', async () => {
    const nowIso = new Date(Date.now() - 5_000).toISOString();
    const mockFetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({
          name: 'Gold',
          symbol: 'XAU',
          price: 2685.4,
          currency: 'USD',
          updatedAt: nowIso,
        }), { status: 200 })
      )
    );

    const quote = await fetchMetalSpotQuote('XAU', { fetchImpl: mockFetch });
    expect(quote.symbol).toBe('XAU');
    expect(quote.price).toBe(2685.4);
    expect(quote.receipt.sourceId).toBe('gold-api');

    const stored = await commoditiesStore.fetchMetal('XAU', { force: true, fetchImpl: mockFetch });
    expect(stored.price).toBe(2685.4);
    expect(commoditiesStore.getSnapshot().quotes.XAU.cadence).toBe(CADENCE_TYPES.LIVE);
    expect(JSON.parse(localStorage.getItem(COMMODITIES_CACHE_KEY)).XAU.price).toBe(2685.4);
    expect(healthStore.getSnapshot().sourceStates['gold-api']?.observationStatus).toBe('READY');
    expect(healthStore.getSnapshot().sourceStates['gold-api']?.lastResult).toBe('SUCCESS');
    expect(healthStore.getSnapshot().receipts.some((r) => r.receipt?.sourceId === 'gold-api')).toBe(true);
  });

  it('demotes aged (>120s) quotes to LAST_TRADED and rejects expired (>=72h) Gold API payloads', async () => {
    const tenMinutesAgo = new Date(Date.now() - 10 * 60_000).toISOString();
    const agedFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        name: 'Gold',
        symbol: 'XAU',
        price: 2670.0,
        currency: 'USD',
        updatedAt: tenMinutesAgo,
      }), { status: 200 })
    );

    await commoditiesStore.fetchMetal('XAU', { force: true, fetchImpl: agedFetch });
    expect(commoditiesStore.getSnapshot().quotes.XAU.cadence).toBe(CADENCE_TYPES.LAST_TRADED);

    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60_000).toISOString();
    const expiredFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        name: 'Silver',
        symbol: 'XAG',
        price: 30.5,
        currency: 'USD',
        updatedAt: tenDaysAgo,
      }), { status: 200 })
    );

    await expect(
      commoditiesStore.fetchMetal('XAG', { force: true, fetchImpl: expiredFetch })
    ).rejects.toThrow(/older than 72 hours/i);
    expect(commoditiesStore.getSnapshot().quotes.XAG.cadence).toBe(CADENCE_TYPES.UNAVAILABLE);
    expect(commoditiesStore.getSnapshot().quotes.XAG.value).toBeNull();
    expect(healthStore.getSnapshot().sourceStates['gold-api']?.lastResult).toBe('REQUEST_FAILED');
    expect(
      healthStore.getSnapshot().receipts.some((r) => r.receipt?.sourceId === 'gold-api' && r.receipt?.state === 'FAILED')
    ).toBe(true);
  });

  it('clears retained commodities cache when newsapp:cache-cleared event fires', () => {
    localStorage.setItem(COMMODITIES_CACHE_KEY, JSON.stringify({
      XAU: { symbol: 'XAU', currency: 'USD', price: 2500, collectedAt: new Date().toISOString(), collectedMs: Date.now() },
    }));
    commoditiesStore.init();
    expect(commoditiesStore.getSnapshot().quotes.XAU).toBeTruthy();

    localStorage.removeItem(COMMODITIES_CACHE_KEY);
    window.dispatchEvent(new CustomEvent('newsapp:cache-cleared', { detail: { target: 'commodities' } }));
    expect(commoditiesStore.getSnapshot().quotes.XAU).toBeUndefined();
  });

  it('fences in-flight fetchMetal responses so newsapp:cache-cleared never restores purged values', async () => {
    let resolveResponse;
    const delayedFetch = vi.fn().mockImplementation(
      () => new Promise((resolve) => {
        resolveResponse = resolve;
      })
    );

    const inflight = commoditiesStore.fetchMetal('XAU', { force: true, fetchImpl: delayedFetch });
    await vi.waitFor(() => expect(delayedFetch).toHaveBeenCalledTimes(1));
    window.dispatchEvent(new CustomEvent('newsapp:cache-cleared', { detail: { target: 'commodities' } }));

    resolveResponse(
      new Response(JSON.stringify({
        name: 'Gold',
        symbol: 'XAU',
        price: 2720,
        currency: 'USD',
        updatedAt: new Date(Date.now() - 3_000).toISOString(),
      }), { status: 200 })
    );

    await expect(inflight).rejects.toThrow(/cache clear/i);
    expect(commoditiesStore.getSnapshot().quotes.XAU).toBeUndefined();
    expect(localStorage.getItem(COMMODITIES_CACHE_KEY)).toBeNull();
  });
});
