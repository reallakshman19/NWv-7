// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CURRENCY_API_JSDELIVR_SOURCE_ID,
  CURRENCY_API_PAGES_SOURCE_ID,
} from '../../registry/sourceRegistry.js';
import { fetchCurrencyApiRate } from './currencyApiClient.js';
import { OMR_INR_STORAGE_KEY, macroStore } from './macroStore.js';

describe('currencyApiClient (fawazahmed0 Pages & jsDelivr fallbacks)', () => {
  beforeEach(() => {
    localStorage.clear();
    macroStore.init();
  });

  afterEach(() => {
    localStorage.clear();
    macroStore.init();
  });
  it('fetches and qualifies OMR/INR from Currency API Pages with credentials omit and strict origin match', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        date: today,
        omr: { inr: 221.45, usd: 2.6008 },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const obs = await fetchCurrencyApiRate('OMR', 'INR', {
      sourceId: CURRENCY_API_PAGES_SOURCE_ID,
      fetchImpl: mockFetch,
    });

    expect(mockFetch).toHaveBeenCalledWith(
      'https://latest.currency-api.pages.dev/v1/currencies/omr.json',
      expect.objectContaining({ credentials: 'omit', redirect: 'error' })
    );
    expect(obs.base).toBe('OMR');
    expect(obs.quote).toBe('INR');
    expect(obs.rate).toBe(221.45);
    expect(obs.date).toBe(today);
    expect(obs.deliverySource).toBe(CURRENCY_API_PAGES_SOURCE_ID);
    expect(obs.receipt.sourceId).toBe(CURRENCY_API_PAGES_SOURCE_ID);
  });

  it('supports jsDelivr CDN mirror fallback and rejects invalid negative rates', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({
        date: today,
        omr: { inr: -5 },
      }), { status: 200 })
    );

    await expect(
      fetchCurrencyApiRate('OMR', 'INR', {
        sourceId: CURRENCY_API_JSDELIVR_SOURCE_ID,
        fetchImpl: mockFetch,
      })
    ).rejects.toThrow(/Invalid rate/);

    expect(mockFetch).toHaveBeenCalledWith(
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/omr.json',
      expect.objectContaining({ credentials: 'omit', redirect: 'error' })
    );
  });

  it('retains Currency API OMR/INR deliverySource attribution across macroStore.init() reloads', () => {
    const today = new Date().toISOString().slice(0, 10);
    const nowMs = Date.now();
    macroStore.writeStorageCache(
      OMR_INR_STORAGE_KEY,
      {
        base: 'OMR',
        quote: 'INR',
        rate: 221.45,
        date: today,
        referenceProvider: null,
        deliverySource: CURRENCY_API_PAGES_SOURCE_ID,
      },
      nowMs
    );

    macroStore.init();
    const restored = macroStore.getSnapshot().ratesByPair['OMR/INR']?.value;
    expect(restored).toBeTruthy();
    expect(restored.rate).toBe(221.45);
    expect(restored.deliverySource).toBe(CURRENCY_API_PAGES_SOURCE_ID);
  });
});
