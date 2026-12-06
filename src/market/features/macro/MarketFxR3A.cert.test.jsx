// @vitest-environment jsdom
import React from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { macroStore } from './macroStore.js';
import { fxClient } from './fxClient.js';
import * as ecbFxReference from './ecbFxReference.js';
import { canConvertFxRate, evaluateFxObservation } from './fxFreshness.js';
import { FXQuickConverter } from './FXQuickConverter.jsx';
import { CurrencyMacroPanel } from './CurrencyMacroPanel.jsx';
import { MarketFxRates } from './MarketFxRates.jsx';
import { getFxRateCacheKey } from './fxMath.js';

const NOW = Date.UTC(2026, 10, 22, 12);
const observation = (base, date = base === 'USD' ? '2026-11-20' : '2026-11-22') => ({
  base, quote: 'INR', rate: base === 'OMR' ? 220 : 88, date,
  ...(base === 'USD' ? { referenceProvider: 'ecb' } : {}),
  payload: { base, quote: 'INR', rate: base === 'OMR' ? 220 : 88, date,
    ...(base === 'USD' ? { referenceProvider: 'ecb' } : {}) },
  checkedAt: NOW
});

describe('Market R3A — FX freshness, conversion and concurrency regressions', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })));
    localStorage.clear();
    macroStore.init();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    macroStore.init();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('classifies based on the provider observation and rejects malformed/future dates', () => {
    expect(evaluateFxObservation('2026-11-22', NOW)?.freshness).toBe('FRESH');
    expect(evaluateFxObservation('2026-11-20', NOW)?.freshness).toBe('DATED_WARNING');
    expect(evaluateFxObservation('2026-11-13', NOW)?.freshness).toBe('EXPIRED');
    expect(evaluateFxObservation('2026-02-30', NOW)).toBeNull();
    expect(evaluateFxObservation('2026-11-24', NOW)).toBeNull();
    expect(canConvertFxRate(observation('OMR', '2026-11-13'), NOW)).toBe(false);
    expect(canConvertFxRate(observation('OMR', '2026-11-20'), NOW)).toBe(true);
  });

  it('does not upgrade an expired observation when its cache was checked minutes ago', () => {
    localStorage.setItem('newsapp.omr-inr.frankfurter.v1', JSON.stringify({
      payload: observation('OMR', '2026-11-13').payload, checkedAt: NOW - 5 * 60_000
    }));
    macroStore.init();
    const entry = macroStore.getSnapshot().ratesByPair['OMR/INR'];
    expect(entry.status).toBe('ready');
    expect(entry.value.freshness).toBe('EXPIRED');
    expect(entry.value.isHistorical).toBe(true);
  });

  it.each([
    ['empty', null, 1],
    ['fresh ECB', { referenceProvider: 'ecb', date: '2026-11-20' }, 0],
    ['fresh legacy blend', { date: '2026-11-22' }, 1],
    ['fresh explicitly non-ECB', { referenceProvider: 'blend', date: '2026-11-22' }, 1],
    ['expired ECB', { referenceProvider: 'ecb', date: '2026-11-17' }, 1]
  ])('qualifies automatic USD/INR lookup with %s cache', async (_label, cached, expectedCalls) => {
    if (cached) localStorage.setItem('newsapp.usd-inr.frankfurter.v1', JSON.stringify({
      payload: { base: 'USD', quote: 'INR', rate: 81, ...cached }, checkedAt: NOW - 1000
    }));
    macroStore.init();
    if (cached && cached.referenceProvider !== 'ecb') {
      expect(macroStore.getSnapshot().ratesByPair['USD/INR']).toBeUndefined();
    }
    const fetch = vi.spyOn(fxClient, 'fetchLatestRate').mockResolvedValue(observation('USD'));
    const result = await macroStore.fetchRate('USD', 'INR');
    expect(fetch).toHaveBeenCalledTimes(expectedCalls);
    expect(result.referenceProvider).toBe('ecb');
    expect(result.rate).toBe(expectedCalls ? 88 : 81);
    expect(macroStore.getSnapshot().ratesByPair['USD/INR'].value.referenceProvider).toBe('ecb');
  });

  it('never restores a legacy USD/INR blend if the authorized lookup fails', async () => {
    const raw = JSON.stringify({
      payload: { base: 'USD', quote: 'INR', rate: 81, date: '2026-11-22' }, checkedAt: NOW - 1000
    });
    localStorage.setItem('newsapp.usd-inr.frankfurter.v1', raw);
    macroStore.init();
    const fetch = vi.spyOn(fxClient, 'fetchLatestRate').mockRejectedValue(new Error('offline'));
    vi.spyOn(ecbFxReference, 'fetchEcbUsdInr').mockRejectedValue(new Error('ECB unavailable'));
    await expect(macroStore.fetchRate('USD', 'INR')).rejects.toThrow('offline');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(macroStore.getSnapshot().ratesByPair['USD/INR']).toMatchObject({ status: 'error' });
    expect(macroStore.getSnapshot().ratesByPair['USD/INR'].value).toBeUndefined();
    // Do not rewrite legacy storage as an ECB-derived rate.
    expect(localStorage.getItem('newsapp.usd-inr.frankfurter.v1')).toBe(raw);
  });

  it('rechecks in-memory provenance and excludes unqualified fallback data', async () => {
    // Seed the pre-fix in-memory shape independently of storage admission.
    const unqualified = { base: 'USD', quote: 'INR', rate: 81, date: '2026-11-22' };
    macroStore.state.ratesByPair['USD/INR'] = { status: 'ready', value: unqualified };
    const fetch = vi.spyOn(fxClient, 'fetchLatestRate').mockRejectedValue(new Error('offline'));
    vi.spyOn(ecbFxReference, 'fetchEcbUsdInr').mockRejectedValue(new Error('ECB unavailable'));
    await expect(macroStore.fetchRate('USD', 'INR')).rejects.toThrow('offline');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(macroStore.getSnapshot().ratesByPair['USD/INR'].value).toBeUndefined();
  });

  it('rejects an unqualified USD/INR response before storing it', async () => {
    const result = observation('USD');
    delete result.referenceProvider;
    delete result.payload.referenceProvider;
    vi.spyOn(fxClient, 'fetchLatestRate').mockResolvedValue(result);
    vi.spyOn(ecbFxReference, 'fetchEcbUsdInr').mockRejectedValue(new Error('ECB unavailable'));
    await expect(macroStore.fetchRate('USD', 'INR')).rejects.toThrow('ECB-derived reference');
    expect(macroStore.getSnapshot().ratesByPair['USD/INR'].value).toBeUndefined();
    expect(localStorage.getItem('newsapp.usd-inr.frankfurter.v1')).toBeNull();
  });

  it('retains a dated ECB USD/INR cross when the primary transport times out', async () => {
    // [SIMULATED] Frankfurter stalls. The newer ECB INR leg has no matching USD leg.
    const csv = [
      'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE',
      'EXR.D.INR.EUR.SP00.A,D,INR,EUR,SP00,A,2026-11-19,99',
      'EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-11-19,1.1',
      'EXR.D.INR.EUR.SP00.A,D,INR,EUR,SP00,A,2026-11-20,101'
    ].join('\n');
    const fetch = vi.fn(url => {
      if (url.includes('frankfurter.dev')) return new Promise(() => {});
      if (url.includes('allratestoday.com')) return Promise.resolve(new Response(null, { status: 503 }));
      return Promise.resolve(new Response(csv));
    });
    vi.stubGlobal('fetch', fetch);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const pending = macroStore.fetchRate('USD', 'INR');
      await vi.advanceTimersByTimeAsync(8000);
      const result = await pending;
      expect(fetch).toHaveBeenCalledTimes(3);
      expect(result).toMatchObject({ base: 'USD', quote: 'INR', date: '2026-11-19' });
      expect(result.rate).toBeCloseTo(90);
      expect(result.receipt.sourceId).toBe('ecb-fx-reference');
      expect(result.receipt.providerAsOf).toBe('2026-11-19');
      macroStore.init();
      expect(macroStore.getSnapshot().ratesByPair['USD/INR'].value)
        .toMatchObject({ deliverySource: 'ecb-fx-reference', date: '2026-11-19', rate: result.rate });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['USD', { USD: 1.1, INR: 99 }, 90],
    ['EUR', { INR: 99 }, 99],
    ['GBP', { GBP: 0.8, INR: 99 }, 123.75]
  ])('uses attributed AllRatesToday for %s/INR after both earlier deliveries fail', async (base, rates, expectedRate) => {
    const fetch = vi.fn(async url => url.includes('allratestoday.com')
      ? Response.json({
        amount: 1, base: 'EUR', date: '2026-11-20', rates,
        source: 'European Central Bank reference rates, served by AllRatesToday'
      })
      : new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', fetch);
    const result = await macroStore.fetchRate(base, 'INR');
    expect(fetch.mock.calls.map(([url]) => new URL(url).hostname)).toEqual([
      'api.frankfurter.dev', 'data-api.ecb.europa.eu', 'allratestoday.com'
    ]);
    expect(result).toMatchObject({
      base, quote: 'INR', date: '2026-11-20', referenceProvider: 'ecb',
      receipt: { sourceId: 'all-rates-today-ecb', providerAsOf: '2026-11-20' }
    });
    expect(result.rate).toBeCloseTo(expectedRate);
    expect(localStorage.getItem(getFxRateCacheKey(base, 'INR'))).toBeNull();
    const { container } = render(<MarketFxRates />);
    const row = [...container.querySelectorAll('li')].find(item => item.textContent.includes(base + ' / INR'));
    expect(within(row).getByRole('link', { name: 'AllRatesToday' }).getAttribute('href')).toBe('https://allratestoday.com/');
  });

  it('derives a dated OMR display on first visit without fetching or seeding the OMR converter', async () => {
    vi.spyOn(fxClient, 'fetchLatestRate').mockResolvedValue(observation('USD'));
    await macroStore.fetchRate('USD', 'INR');
    const { container } = render(<MarketFxRates />);
    const row = container.querySelector('li');
    expect(row.textContent).toContain('1 OMR = 228.87 INR');
    expect(row.textContent).toContain('2026-11-20');
    expect(row.textContent).toContain('Peg-derived daily estimate');
    expect(within(row).getByRole('link', { name: 'Central Bank of Oman peg' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Check OMR / INR' })).toBeTruthy();
    expect(fxClient.fetchLatestRate).toHaveBeenCalledExactlyOnceWith('USD', 'INR', expect.any(Object));
    expect(macroStore.getSnapshot().ratesByPair['OMR/INR']).toBeUndefined();
    expect(localStorage.getItem(getFxRateCacheKey('OMR', 'INR'))).toBeNull();
  });

  it('hides an expired direct OMR quote while retaining its date and lookup action', () => {
    localStorage.setItem(getFxRateCacheKey('OMR', 'INR'), JSON.stringify({
      payload: observation('OMR', '2026-11-13').payload, checkedAt: NOW - 60_000
    }));
    macroStore.init();
    const { container } = render(<MarketFxRates />);
    const row = container.querySelector('li');
    expect(row.querySelector('.md3-fx-value')).toBeNull();
    expect(row.textContent).toContain('2026-11-13');
    expect(within(row).getByRole('status').textContent).toBe('Rate unavailable.');
    expect(within(row).getByRole('button', { name: 'Refresh OMR / INR' })).toBeTruthy();
  });

  it('rejects an ECB history response with a weekend row even when the newest row is a valid fixing', async () => {
    const fetch = vi.fn(async () => Response.json(['2026-11-20', '2026-11-21', '2026-11-23'].map(date => ({
      base: 'USD', quote: 'INR', date, rate: 90
    }))));
    await expect(fxClient.fetchRateHistory('2026-11-20', '2026-11-23', 'USD', 'INR', { fetchImpl: fetch }))
      .rejects.toThrow('TARGET calendar');
  });

  it('reuses the USD history before the next fixing and refreshes after its publication cutoff', async () => {
    const prior = [{ date: '2026-11-20', rate: 88 }];
    const current = [...prior, { date: '2026-11-23', rate: 89 }];
    const fetchHistory = vi.spyOn(ecbFxReference, 'fetchEcbUsdInrHistory')
      .mockResolvedValueOnce(prior).mockResolvedValueOnce(current);
    expect(await macroStore.fetchRateHistory('USD', 'INR', 30)).toBe(prior);
    vi.mocked(Date.now).mockReturnValue(Date.parse('2026-11-23T15:14:59Z'));
    expect(await macroStore.fetchRateHistory('USD', 'INR', 30)).toBe(prior);
    vi.mocked(Date.now).mockReturnValue(Date.parse('2026-11-23T15:15:00Z'));
    expect(await macroStore.fetchRateHistory('USD', 'INR', 30)).toBe(current);
    expect(fetchHistory).toHaveBeenCalledTimes(2);
  });

  it('settles both FX pairs when independent responses complete out of order', async () => {
    const deferred = {};
    vi.spyOn(fxClient, 'fetchLatestRate').mockImplementation(base =>
      new Promise(resolve => { deferred[base] = resolve; })
    );
    const omr = macroStore.fetchRate('OMR', 'INR', { force: true });
    const usd = macroStore.fetchRate('USD', 'INR', { force: true });
    expect(macroStore.getSnapshot().ratesByPair['OMR/INR'].status).toBe('loading');
    deferred.USD(observation('USD'));
    await usd;
    deferred.OMR(observation('OMR'));
    await omr;
    const result = macroStore.getSnapshot().ratesByPair;
    expect(result['USD/INR'].status).toBe('ready');
    expect(result['OMR/INR'].status).toBe('ready');
    expect(result['OMR/INR'].value.rate).toBe(220);
  });

  it('retains original expired status after a failed refresh', async () => {
    const fetch = vi.spyOn(fxClient, 'fetchLatestRate');
    fetch.mockResolvedValueOnce(observation('OMR', '2026-11-13'))
      .mockRejectedValueOnce(new Error('offline'));
    await macroStore.fetchRate('OMR', 'INR', { force: true });
    await expect(macroStore.fetchRate('OMR', 'INR', { force: true })).rejects.toThrow('offline');
    const record = macroStore.getSnapshot().ratesByPair['OMR/INR'].value;
    expect(record.date).toBe('2026-11-13');
    expect(record.freshness).toBe('EXPIRED');
    expect(record.warning).toContain('Rate refresh failed');
  });

  it.each([
    ['quick', FXQuickConverter],
    ['desk', CurrencyMacroPanel]
  ])('%s converter displays an expired observation but never computes with it', (label, Component) => {
    localStorage.setItem('newsapp.omr-inr.frankfurter.v1', JSON.stringify({
      payload: observation('OMR', '2026-11-13').payload, checkedAt: NOW - 60_000
    }));
    macroStore.init();
    const { container } = render(React.createElement(Component));
    expect(container.textContent).toContain(label === 'quick' ? 'Currency Reference' : 'Currency & FX Reference Desk');
    expect(container.querySelector('.fx-result-box')?.textContent?.trim()).toBe('—');
    expect(container.textContent).toContain('Expired Rate');
  });
});
