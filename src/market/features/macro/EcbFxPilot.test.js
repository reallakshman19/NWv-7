// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { macroStore, USD_INR_STORAGE_KEY } from './macroStore.js';
import { ALL_RATES_TODAY_FX_SOURCE_ID, ECB_ARCHIVE_SOURCE_ID, fetchEcbUsdInrArchive } from './ecbFxDeliveries.js';
import { ECB_FX_SOURCE_ID } from './ecbFxReference.js';
import { checkPriceSourceRequest } from '../../contracts/priceSourceQualification.js';
import { ecbUsdInrArchiveUrl } from '../../registry/sourceRegistry.js';

const NOW = Date.UTC(2026, 10, 30, 16, 15);
const VERIFIED_AT = NOW - 10 * 60_000;
const ARCHIVE_ORIGIN = 'https://market-reference.example';
const FIXING = '2026-11-30';
const PRIOR_FIXING = '2026-11-27';
const CSV_HEADER = 'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE';
const json = data => new Response(JSON.stringify(data), { status: 200 });
const frankfurter = (date = FIXING) => json({ base: 'USD', quote: 'INR', date, rate: 92 });
const allRatesToday = (date = FIXING) => json({ base: 'EUR', amount: 1, date, rates: { USD: 1.1, INR: 101.2 } });
const unavailable = (status = 503) => new Response(null, { status });
const archiveRow = date => ({ date, usdPerEur: '1.1', inrPerEur: '101.2' });
const archiveEnvelope = (dates = [FIXING]) => ({
  schemaVersion: 1, instrument: 'FX:USD/INR', referenceProvider: 'ecb', checkedAt: VERIFIED_AT,
  observations: dates.map(archiveRow)
});
const ecbCsv = (...dates) => new Response([CSV_HEADER, ...dates.flatMap(date => [
  'EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,' + date + ',1.1',
  'EXR.D.INR.EUR.SP00.A,D,INR,EUR,SP00,A,' + date + ',101.2'
])].join('\n'));
const pair = 'USD/INR';
const current = () => macroStore.getSnapshot().ratesByPair[pair];

describe('USD/INR pilot delivery and retained recovery [SIMULATED]', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    vi.stubEnv('VITE_MARKET_REFERENCE_URL', '');
    localStorage.clear();
    macroStore.init();
  });

  afterEach(() => {
    localStorage.clear();
    macroStore.init();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('advances past a missed fixing on HTTP 200 and a malformed direct ECB result', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(frankfurter(PRIOR_FIXING))
      .mockResolvedValueOnce(new Response('wrong series')).mockResolvedValueOnce(allRatesToday());
    vi.stubGlobal('fetch', fetch);

    const rate = await macroStore.fetchRate('USD', 'INR');
    expect(rate).toMatchObject({ date: FIXING, referenceProvider: 'ecb', deliverySource: ALL_RATES_TODAY_FX_SOURCE_ID, freshness: 'FRESH' });
    expect(rate.rate).toBeCloseTo(92);
    expect(fetch.mock.calls.map(([url]) => new URL(url).hostname)).toEqual([
      'api.frankfurter.dev', 'data-api.ecb.europa.eu', 'allratestoday.com'
    ]);
    expect(localStorage.getItem(USD_INR_STORAGE_KEY)).toBeNull();
  });

  it('recovers the archive with its original provider date and check time after live delivery fails', async () => {
    vi.stubEnv('VITE_MARKET_REFERENCE_URL', ARCHIVE_ORIGIN);
    const fetch = vi.fn().mockResolvedValueOnce(unavailable(429)).mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(json({ base: 'USD', amount: 1, date: FIXING, rates: { USD: 1, INR: 92 } }))
      .mockResolvedValueOnce(json(archiveEnvelope()));
    vi.stubGlobal('fetch', fetch);

    const rate = await macroStore.fetchRate('USD', 'INR');
    expect(rate).toMatchObject({
      date: FIXING, checkedAt: VERIFIED_AT, deliverySource: ECB_ARCHIVE_SOURCE_ID, recovered: true, freshness: 'FRESH',
      receipt: { state: 'HISTORICAL', checkedAt: new Date(VERIFIED_AT).toISOString() }
    });
    expect(fetch.mock.calls.at(-1)[0]).toBe(ARCHIVE_ORIGIN + '/v1/fx/usd-inr?days=7');
    expect(JSON.parse(localStorage.getItem(USD_INR_STORAGE_KEY)).checkedAt).toBe(VERIFIED_AT);
  });

  it('does not replace a newer local fixing or restamp it when every live delivery fails', async () => {
    vi.stubEnv('VITE_MARKET_REFERENCE_URL', ARCHIVE_ORIGIN);
    const payload = { base: 'USD', quote: 'INR', referenceProvider: 'ecb', date: FIXING, rate: 92 };
    localStorage.setItem(USD_INR_STORAGE_KEY, JSON.stringify({ payload, checkedAt: VERIFIED_AT }));
    macroStore.init();
    const fetch = vi.fn().mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(ecbCsv(PRIOR_FIXING))
      .mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(json(archiveEnvelope([PRIOR_FIXING])));
    vi.stubGlobal('fetch', fetch);

    await expect(macroStore.fetchRate('USD', 'INR', { force: true })).rejects.toThrow('503');
    expect(current().value).toMatchObject({ date: FIXING, checkedAt: VERIFIED_AT, recovered: true });
    expect(JSON.parse(localStorage.getItem(USD_INR_STORAGE_KEY)).checkedAt).toBe(VERIFIED_AT);
  });

  it('leaves current USD/INR unavailable when every source fails without retained evidence', async () => {
    const fetch = vi.fn(async () => unavailable());
    vi.stubGlobal('fetch', fetch);

    await expect(macroStore.fetchRate('USD', 'INR')).rejects.toThrow('503');
    expect(current()).toMatchObject({ status: 'error' });
    expect(current().value).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('retains a verified expired archive fixing only for historical use', async () => {
    vi.stubEnv('VITE_MARKET_REFERENCE_URL', ARCHIVE_ORIGIN);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(json(archiveEnvelope(['2026-11-25']))));

    const result = await macroStore.fetchRate('USD', 'INR');
    expect(result).toMatchObject({ isHistorical: true, freshness: 'EXPIRED', checkedAt: VERIFIED_AT });
  });

  it.each([
    ['wrong instrument', { ...archiveEnvelope(), instrument: 'FX:EUR/INR' }],
    ['future check time', { ...archiveEnvelope(), checkedAt: NOW + 1 }],
    ['check predates fixing', { ...archiveEnvelope(), checkedAt: Date.UTC(2026, 10, 29) }],
    ['duplicate dates', archiveEnvelope([FIXING, FIXING])],
    ['descending dates', archiveEnvelope([FIXING, PRIOR_FIXING])],
    ['bad original leg', { ...archiveEnvelope(), observations: [{ ...archiveRow(FIXING), usdPerEur: '0' }] }],
    ['closed session', archiveEnvelope(['2026-11-29'])]
  ])('rejects an archive with %s', async (_label, body) => {
    vi.stubEnv('VITE_MARKET_REFERENCE_URL', ARCHIVE_ORIGIN);
    await expect(fetchEcbUsdInrArchive(7, { now: NOW, fetchImpl: async () => json(body) })).rejects.toThrow();
  });

  it('admits only the configured origin and the approved archive paths', async () => {
    vi.stubEnv('VITE_MARKET_REFERENCE_URL', 'https://market-reference.example/proxy');
    expect(ecbUsdInrArchiveUrl(7)).toBeNull();
    vi.stubEnv('VITE_MARKET_REFERENCE_URL', ARCHIVE_ORIGIN);
    const request = {
      sourceId: ECB_ARCHIVE_SOURCE_ID, action: 'BROWSER_FETCH', kind: 'FX_REFERENCE',
      instrument: { instrumentId: 'FX:USD/INR', type: 'FX', currency: 'INR', displayName: 'USD/INR' }
    };
    expect(checkPriceSourceRequest({ ...request, url: ecbUsdInrArchiveUrl(7) }).allowed).toBe(true);
    expect(checkPriceSourceRequest({ ...request, url: ARCHIVE_ORIGIN + '/v1/fx/usd-inr?days=7&url=https://other.example' }).allowed).toBe(false);
    expect(checkPriceSourceRequest({ ...request, url: 'https://other.example/v1/fx/usd-inr?days=7' }).allowed).toBe(false);
    expect(checkPriceSourceRequest({
      ...request, url: ecbUsdInrArchiveUrl(7), instrument: { ...request.instrument, instrumentId: 'FX:OMR/INR' }
    }).allowed).toBe(false);
  });

  it('uses approved archive history only if it covers the requested horizon', async () => {
    vi.stubEnv('VITE_MARKET_REFERENCE_URL', ARCHIVE_ORIGIN);
    const fetch = vi.fn().mockResolvedValueOnce(json(archiveEnvelope(['2026-11-23', FIXING])))
      .mockResolvedValueOnce(json(archiveEnvelope(['2026-11-23', FIXING])))
      .mockResolvedValueOnce(ecbCsv('2026-11-02', '2026-11-23', FIXING));
    vi.stubGlobal('fetch', fetch);

    expect((await macroStore.fetchRateHistory('USD', 'INR', 7)).map(({ date }) => date)).toEqual(['2026-11-23', FIXING]);
    expect((await macroStore.fetchRateHistory('USD', 'INR', 30)).map(({ date }) => date))
      .toEqual(['2026-11-02', '2026-11-23', FIXING]);
    expect(macroStore.getSnapshot().historySourcesByPair[pair]).toEqual({ 7: ECB_ARCHIVE_SOURCE_ID, 30: ECB_FX_SOURCE_ID });
    expect(fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('days'))).toEqual(['7', '30', null]);
  });

  it('advances past incomplete live histories and retains partial data if every source lacks the fixing', async () => {
    const frankfurterRows = [{ base: 'USD', quote: 'INR', date: PRIOR_FIXING, rate: 92 }];
    const allRatesRows = { amount: 1, base: 'EUR', rates: { [FIXING]: { USD: 1.1, INR: 101.2 } } };
    const fetch = vi.fn().mockResolvedValueOnce(ecbCsv('2026-11-26'))
      .mockResolvedValueOnce(json(frankfurterRows)).mockResolvedValueOnce(json(allRatesRows))
      .mockResolvedValueOnce(ecbCsv('2026-11-26'))
      .mockResolvedValueOnce(json(frankfurterRows)).mockResolvedValueOnce(unavailable());
    vi.stubGlobal('fetch', fetch);

    expect((await macroStore.fetchRateHistory('USD', 'INR', 7)).at(-1).date).toBe(FIXING);
    expect((await macroStore.fetchRateHistory('USD', 'INR', 30)).at(-1).date).toBe(PRIOR_FIXING);
    expect(macroStore.getSnapshot().historySourcesByPair[pair])
      .toEqual({ 7: ALL_RATES_TODAY_FX_SOURCE_ID, 30: 'frankfurter' });
  });

  it('accepts an archive verification completed while a browser read is in flight', async () => {
    vi.stubEnv('VITE_MARKET_REFERENCE_URL', ARCHIVE_ORIGIN);
    const checkedAt = NOW + 1000;
    const fetchImpl = async () => {
      vi.mocked(Date.now).mockReturnValue(checkedAt + 100);
      return json({ ...archiveEnvelope(), checkedAt });
    };
    const recovered = await fetchEcbUsdInrArchive(7, { now: NOW, fetchImpl });
    expect(recovered.result.checkedAt).toBe(checkedAt);
    expect(recovered.result.receipt.checkedAt).toBe(new Date(checkedAt).toISOString());
  });

  it('uses a newer fixing written by another tab during an acquisition', async () => {
    let resolvePrimary;
    const fetch = vi.fn().mockImplementationOnce(() => new Promise(resolve => { resolvePrimary = resolve; }))
      .mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(unavailable());
    vi.stubGlobal('fetch', fetch);
    const pending = macroStore.fetchRate('USD', 'INR');
    await vi.waitFor(() => expect(resolvePrimary).toBeTypeOf('function'));
    const payload = { base: 'USD', quote: 'INR', date: FIXING, rate: 93, referenceProvider: 'ecb' };
    localStorage.setItem(USD_INR_STORAGE_KEY, JSON.stringify({ payload, checkedAt: VERIFIED_AT }));
    resolvePrimary(frankfurter(PRIOR_FIXING));

    await expect(pending).resolves.toMatchObject({ date: FIXING, rate: 93, checkedAt: VERIFIED_AT });
    expect(current().value.checkedAt).toBe(VERIFIED_AT);
    expect(JSON.parse(localStorage.getItem(USD_INR_STORAGE_KEY))).toEqual({ payload, checkedAt: VERIFIED_AT });
  });

  it('lets a new caller start after its predecessor aborts and protects the new state', async () => {
    const controller = new AbortController();
    let resolveOld;
    const fetch = vi.fn().mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
      .mockResolvedValueOnce(frankfurter());
    vi.stubGlobal('fetch', fetch);
    const old = macroStore.fetchRate('USD', 'INR', { signal: controller.signal });
    const oldOutcome = expect(old).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(resolveOld).toBeTypeOf('function'));
    controller.abort();
    const newer = macroStore.fetchRate('USD', 'INR');
    resolveOld(frankfurter(PRIOR_FIXING));

    await oldOutcome;
    await expect(newer).resolves.toMatchObject({ date: FIXING });
    expect(current().value.date).toBe(FIXING);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('clears an outstanding FX request without clearing a newer flight', async () => {
    let resolveOld;
    let resolveNew;
    const fetch = vi.fn().mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { resolveNew = resolve; }));
    vi.stubGlobal('fetch', fetch);
    const old = macroStore.fetchRate('USD', 'INR');
    const oldOutcome = expect(old).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(resolveOld).toBeTypeOf('function'));
    window.dispatchEvent(new CustomEvent('nw7:cache-cleared', { detail: { target: 'fx' } }));
    const newer = macroStore.fetchRate('USD', 'INR');
    await vi.waitFor(() => expect(resolveNew).toBeTypeOf('function'));
    resolveOld(frankfurter(PRIOR_FIXING));
    await oldOutcome;
    expect(current().status).toBe('loading');
    expect(localStorage.getItem(USD_INR_STORAGE_KEY)).toBeNull();
    const joined = macroStore.fetchRate('USD', 'INR');
    resolveNew(frankfurter());
    await expect(newer).resolves.toMatchObject({ date: FIXING });
    await expect(joined).resolves.toMatchObject({ date: FIXING });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
