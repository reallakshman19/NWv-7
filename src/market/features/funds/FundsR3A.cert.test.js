// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fundClient } from './fundClient.js';
import { healthStore } from '../health/healthStore.js';
import { FUND_HISTORY_STORAGE_KEY, FUND_NAV_STORAGE_KEY, fundStore, getIstDayKey } from './fundStore.js';

function simulatedLatestNav(code, now) {
  const [year, month, day] = getIstDayKey(now - 86400000).split('-');
  const fetchImpl = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      status: 'SUCCESS',
      meta: { scheme_code: Number(code), scheme_name: '[SIMULATED] Fund' },
      data: [{ date: [day, month, year].join('-'), nav: '121.45' }]
    })
  });
  return fundClient.acquireLatestNav(code, { now, fetchImpl });
}

describe('Market R3A — MFapi cooldown and NAV recovery', () => {
  beforeEach(() => {
    localStorage.clear();
    fundClient.clearCooldown();
    fundStore.init();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fundClient.clearCooldown();
    localStorage.clear();
    fundStore.init();
  });

  it('prevents fund-name searches while provider cooldown is active', async () => {
    const now = Date.now();
    fundClient.setCooldown(120, now);
    const fetchImpl = vi.fn();
    await expect(fundClient.searchFunds('Axis Bluechip', { fetchImpl }))
      .rejects.toMatchObject({ status: 429 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ['mismatched scheme', 125498, { date: '23-11-2026', nav: '118' }],
    ['older source date', 125497, { date: '19-11-2026', nav: '118' }],
    ['malformed NAV', 125497, { date: '23-11-2026', nav: [118] }]
  ])('[SIMULATED] recovers from a %s using the bounded MFapi endpoint', async (_, primaryCode, primaryRow) => {
    const code = '125497';
    const now = Date.UTC(2026, 10, 24, 12);
    const navResponse = (schemeCode, data) => ({
      ok: true,
      status: 200,
      json: async () => ({ status: 'SUCCESS', meta: { scheme_code: schemeCode, scheme_name: 'Test Fund' }, data })
    });
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(navResponse(primaryCode, [primaryRow]))
      .mockResolvedValueOnce(navResponse(125497, [
        { date: '20-11-2026', nav: '120' }, { date: '23-11-2026', nav: '121' }
      ]));

    const result = await fundClient.fetchLatestNav(code, { fetchImpl, now, notBefore: '2026-11-20' });
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      'https://api.mfapi.in/mf/125497/latest',
      'https://api.mfapi.in/mf/125497?startDate=2026-11-11&endDate=2026-11-24'
    ]);
    expect(result).toMatchObject({
      schemeCode: code, date: '2026-11-23', nav: 121,
      receipt: { sourceId: 'mfapi', providerAsOf: '2026-11-23', originalUrl: fetchImpl.mock.calls[1][0] }
    });
  });

  it.each([
    [125498, [{ date: '05-12-2026', nav: '112.50' }], /SCHEME_CODE_MISMATCH/],
    [125497, [{ date: '21-11-2026', nav: '112.50' }], /outside the requested window/],
    [125497, [{ date: '06-12-2026', nav: '112.50' }], /outside the requested window/],
    [125497, [{ date: '05-12-2026', nav: '112.50' }, { date: '05-12-2026', nav: '113' }], /Conflicting NAV/],
  ])('rejects invalid bounded history for code %s', async (schemeCode, data, expectedError) => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ status: 'SUCCESS', meta: { scheme_code: schemeCode, scheme_name: 'Test Fund' }, data }),
    });
    const now = Date.parse('2026-12-04T19:15:00Z'); // Dec 5 in India
    await expect(fundClient.fetchWindowHistory('125497', { fetchImpl, now })).rejects.toThrow(expectedError);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      'https://api.mfapi.in/mf/125497?startDate=2026-11-22&endDate=2026-12-05'
    ]);
  });

  it('[SIMULATED] gives the bounded MFapi fallback time to finish after /latest stalls', async () => {
    vi.useFakeTimers();
    try {
      const now = Date.UTC(2026, 10, 24, 12);
      const fetchImpl = vi.fn()
        .mockImplementationOnce(() => new Promise(() => {}))
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({
          status: 'SUCCESS', meta: { scheme_code: 125497, scheme_name: 'Test Fund' },
          data: [{ date: '23-11-2026', nav: '121' }]
        }) });
      const pending = fundClient.fetchLatestNav('125497', { fetchImpl, now });
      const check = expect(pending).resolves.toMatchObject({ date: '2026-11-23', nav: 121 });
      await vi.advanceTimersByTimeAsync(4000);
      await check;
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses the documented history date parameters and retains the provider NAV date', async () => {
    const now = Date.parse('2026-12-04T19:15:00Z'); // Dec 5 in India
    const fetchImpl = vi.fn().mockResolvedValue({
      ok:true, status:200, json:async()=>({
        status:'SUCCESS', meta:{scheme_code:125497,scheme_name:'Test Fund'},
        data:[{date:'04-12-2026',nav:'120.1254'}],
      }),
    });
    const result = await fundClient.fetchFundHistory('125497',{fetchImpl,now});
    const url = 'https://api.mfapi.in/mf/125497?startDate=1950-01-01&endDate=2026-12-05';
    expect(fetchImpl.mock.calls.map(([request])=>request)).toEqual([url]);
    expect(result).toMatchObject({schemeCode:'125497',latestDate:'2026-12-04',latestNav:120.1254,
      receipt:{originalUrl:url,providerAsOf:'2026-12-04'}});
  });

  it('retains the dated NAV when an explicit refresh fails', async () => {
    const verified = {
      schemeCode: '123456', schemeName: 'Test Fund', nav: 52.13,
      date: '2026-11-20', delivery: 'provider', checkedAt: Date.now()
    };
    const transport = vi.spyOn(fundClient, 'fetchLatestNav');
    transport.mockResolvedValueOnce(verified).mockRejectedValueOnce(new Error('offline'));
    await fundStore.fetchSchemeNav('123456', { force: true });
    await expect(fundStore.fetchSchemeNav('123456', { force: true })).rejects.toThrow('offline');
    const item = fundStore.getSnapshot().navByCode['123456'];
    expect(item.status).toBe('error');
    expect(item.value).toEqual(verified);
    expect(item.value.date).toBe('2026-11-20');
    expect(item.error).toContain('offline');
  });

  it('retains the newer NAV after a CORS failure and an older bounded history response', async () => {
    const now = Date.UTC(2026, 10, 23, 12);
    const code = '125497';
    const prior = {
      schemeCode: code, schemeName: 'Test Fund', nav: 120,
      date: '2026-11-22', delivery: 'provider', checkedAt: now
    };
    const original = fundClient.fetchLatestNav.bind(fundClient);
    const latest = vi.spyOn(fundClient, 'fetchLatestNav');
    const historyFetch = vi.fn(async url => {
      if (url.endsWith('/latest')) throw new TypeError('Failed to fetch');
      return { ok: true, status: 200, json: async () => ({
        status: 'SUCCESS', meta: { scheme_code: Number(code), scheme_name: 'Test Fund' },
        data: [{ date: '18-11-2026', nav: '118' }]
      }) };
    });
    latest.mockResolvedValueOnce(prior)
      .mockImplementationOnce(() => original(code, { now, fetchImpl: historyFetch }))
      .mockResolvedValueOnce({ ...prior, date: '2026-11-23', nav: 121 });

    await fundStore.fetchSchemeNav(code, { force: true });
    await expect(fundStore.fetchSchemeNav(code, { force: true })).rejects.toThrow('older NAV');
    expect(historyFetch).toHaveBeenCalledTimes(2);
    expect(fundStore.getSnapshot().navByCode[code]).toMatchObject({ status: 'error', value: prior });
    await expect(fundStore.fetchSchemeNav(code)).resolves.toMatchObject({ date: '2026-11-23', nav: 121 });
  });

  it('honors a newer durable history date when the scheme has no in-memory NAV', async () => {
    const code = '125497';
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const cached = { schemeName: 'Test Fund', latestDate: today, latestNav: 122, checkedAt: Date.now() };
    localStorage.setItem(FUND_HISTORY_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, schemes: { [code]: cached } }));
    fundStore.init();
    vi.spyOn(fundClient, 'fetchLatestNav').mockResolvedValue({
      schemeCode: code, date: yesterday, nav: 117, checkedAt: Date.now()
    });

    await expect(fundStore.fetchSchemeNav(code, { force: true })).rejects.toThrow('older NAV');
    expect(fundStore.getSnapshot().navByCode[code]).toMatchObject({
      status: 'error', value: { date: today, nav: 122, checkedAt: cached.checkedAt }
    });
  });

  it('[SIMULATED] retains the exact-scheme NAV and original clocks through reload and an offline refresh', async () => {
    const now = Date.now();
    const code = '125497';
    const value = await simulatedLatestNav(code, now);
    const fetchLatest = vi.spyOn(fundClient, 'fetchLatestNav')
      .mockResolvedValueOnce(value)
      .mockRejectedValueOnce(new TypeError('offline'));
    await fundStore.fetchSchemeNav(code, { force: true });

    fundStore.init();
    expect(fundStore.newestKnownNav('125498')).toBeNull();
    expect(fundStore.newestKnownNav(code)).toEqual({ ...value, delivery: 'cache' });
    await expect(fundStore.fetchSchemeNav(code, { force: true })).rejects.toThrow('offline');
    expect(fetchLatest).toHaveBeenCalledTimes(2);
    expect(fundStore.getSnapshot().navByCode[code]).toMatchObject({
      status: 'error', value: { ...value, delivery: 'cache' }
    });
    expect(fundStore.newestKnownNav(code, Date.now() + 7 * 86400000)).toBeNull();
  });

  it('[SIMULATED] expires a formerly successful NAV kept in memory after a failed refresh', async () => {
    const now = Date.now();
    const code = '125497';
    const value = await simulatedLatestNav(code, now);
    vi.spyOn(fundClient, 'fetchLatestNav').mockResolvedValueOnce(value).mockRejectedValueOnce(new Error('offline'));
    await fundStore.fetchSchemeNav(code, { force: true });
    await expect(fundStore.fetchSchemeNav(code, { force: true })).rejects.toThrow('offline');
    expect(fundStore.newestKnownNav(code)?.receipt).toEqual(value.receipt);
    expect(fundStore.newestKnownNav(code, now + 7 * 86400000)).toBeNull();
  });

  it('[SIMULATED] bounds local NAV retention and rejects a stored receipt for another scheme', async () => {
    const now = Date.now();
    const codes = Array.from({ length: 13 }, (_, index) => String(125490 + index));
    const values = await Promise.all(codes.map((code, index) => simulatedLatestNav(code, now - (13 - index) * 1000)));
    const stored = values.map(value => [value.schemeCode, value]);
    stored.push(['125503', { ...values[0], schemeCode: '125503' }]);
    localStorage.setItem(FUND_NAV_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, entries: stored }));
    fundStore.init();

    expect(fundStore.newestKnownNav(codes[0])).toBeNull();
    expect(fundStore.newestKnownNav(codes[1])).toMatchObject({ delivery: 'cache', nav: 121.45 });
    expect(fundStore.newestKnownNav('125503')).toBeNull();
  });

  it('[SIMULATED] discards a cross-tab write started before clear and preserves a newer lookup', async () => {
    const purgedAt = Date.now() - 2000;
    const older = await simulatedLatestNav('125496', purgedAt - 1000);
    const newer = await simulatedLatestNav('125497', purgedAt + 1000);
    fundStore.handleRemoteCacheCleared(new MessageEvent('message', { data: purgedAt }));

    const entries = [[older.schemeCode, older], [newer.schemeCode, newer]];
    const newValue = JSON.stringify({ schemaVersion: 1, entries });
    localStorage.setItem(FUND_NAV_STORAGE_KEY, newValue);
    window.dispatchEvent(new StorageEvent('storage', { key: FUND_NAV_STORAGE_KEY, newValue }));

    expect(fundStore.newestKnownNav(older.schemeCode)).toBeNull();
    expect(fundStore.newestKnownNav(newer.schemeCode)).toEqual({ ...newer, delivery: 'cache' });
    expect(JSON.parse(localStorage.getItem(FUND_NAV_STORAGE_KEY)).entries).toEqual([[newer.schemeCode, newer]]);
  });

  it('[SIMULATED] does not restore cleared NAV storage from an in-flight lookup', async () => {
    const code = '125497';
    const value = await simulatedLatestNav(code, Date.now());
    let finish;
    const lookup = new Promise(resolve => { finish = resolve; });
    vi.spyOn(fundClient, 'fetchLatestNav')
      .mockResolvedValueOnce(value)
      .mockReturnValueOnce(lookup)
      .mockImplementationOnce(() => simulatedLatestNav(code, Date.now()));
    await fundStore.fetchSchemeNav(code, { force: true });
    expect(localStorage.getItem(FUND_NAV_STORAGE_KEY)).not.toBeNull();
    const pending = fundStore.fetchSchemeNav(code, { force: true });

    healthStore.purgeCaches('nav');
    finish(value);
    await expect(pending).rejects.toThrow('NAV cache cleared');
    expect(localStorage.getItem(FUND_NAV_STORAGE_KEY)).toBeNull();
    expect(fundStore.newestKnownNav(code)).toBeNull();

    await fundStore.fetchSchemeNav(code, { force: true });
    expect(localStorage.getItem(FUND_NAV_STORAGE_KEY)).not.toBeNull();
  });

  it('[SIMULATED] keeps imported NAV history without treating it as a verified quote', async () => {
    const code = '125497';
    const value = await simulatedLatestNav(code, Date.now());
    const imported = {
      schemaVersion: 1,
      savedCodes: [code],
      historyCache: {
        [code]: {
          schemeName: value.schemeName, latestDate: value.date, latestNav: value.nav, checkedAt: value.checkedAt,
          observations: [{ date: value.date, nav: value.nav }],
          fullHistoryVerified: true, delivery: 'provider', cacheOrigin: 'provider-fetch', receipt: value.receipt
        }
      }
    };

    expect(fundStore.importJson(JSON.stringify(imported))).toMatchObject({ ok: true });
    fundStore.init();
    expect(fundStore.getSnapshot().historyCache[code]).toMatchObject({
      observations: [{ date: value.date, nav: value.nav }], delivery: 'imported',
      fullHistoryVerified: false, receipt: null
    });
    expect(fundStore.newestKnownNav(code)).toBeNull();
    expect(localStorage.getItem(FUND_NAV_STORAGE_KEY)).toBeNull();
    expect(fundStore.exportCsv()).not.toContain(String(value.nav));
  });
});
