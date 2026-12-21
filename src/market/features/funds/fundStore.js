import { reconcileSavedKeys, retainMarketConflict, runMarketWrite } from '../../contracts/localRecordReconciliation.js';
/**
 * NewsnWeather Market Desk R2.1 - WP-05 Mutual Funds Store & Persistence
 * Manages saved funds watchlist, scheme historical series cache,
 * concurrency queue (max 3), and bounded local retention of successful MFapi NAVs.
 *
 * Conforms to storage keys:
 * - Legacy: newsapp.market-saved-funds.v1 (Array of strings, max 12)
 * - R2.1: newsapp.market-fund-history.v1 (Schema v1, max 12 schemes, max 4000 obs)
 * - Latest NAV: newsapp.market-fund-nav.v1 (Schema v1, max 12 schemes, up to seven days)
 */

import { useSyncExternalStore } from 'react';
import { MARKET_LEGACY_STORAGE_KEYS, MARKET_R21_STORAGE_KEYS } from '../../contracts/storagePolicy.js';
import { canonicalFundCode, planLegacySavedFunds, MAX_SAVED_FUNDS } from '../../contracts/instrumentIdentity.js';
import { fundClient } from './fundClient.js';
import { isSourceClock, validateSourceReceipt } from '../../contracts/sourceReceipt.js';
import { recordMarketSourceReceipt, recordMarketSourceFailure } from '../health/marketSourceRecorder.js';
import { fundNavDateWindow, normalizeDateToIso, sanitizeAndSortNavHistory } from './fundMath.js';
import {fundScope,beginInstrument,fundNavReceipt,fundHistoryReceipt,publishInstrumentView} from '../health/instrumentObservability.js';

export const SAVED_FUNDS_STORAGE_KEY = MARKET_LEGACY_STORAGE_KEYS.funds; // 'newsapp.market-saved-funds.v1'
export const FUND_HISTORY_STORAGE_KEY = MARKET_R21_STORAGE_KEYS.selectedFundHistory; // 'newsapp.market-fund-history.v1'

export const FUND_NAV_STORAGE_KEY = 'newsapp.market-fund-nav.v1'; // Data Health's NAV cache target
export const MAX_CONCURRENT_REQUESTS = 3;
export const MAX_HISTORY_SCHEMES = 12;
export const MAX_OBSERVATIONS_PER_SCHEME = 4000;

const IST_OFFSET_MS = 19800000; // +05:30
const ONE_DAY_MS = 86400000;
const NAV_RETENTION_MS = 7 * ONE_DAY_MS;
const MAX_NAV_RECORD_LENGTH = 4096;

// Formula injection regex
const FORMULA_START_REGEX = /^[=+@\t\r|-]/;

/**
 * Returns YYYY-MM-DD day key in Indian Standard Time (IST).
 * @param {number} ms 
 * @returns {string}
 */
export function getIstDayKey(ms = Date.now()) {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Verifies that the observation still belongs to the exact historical MFapi lookup.
 * @param {object|null} value NAV observation as returned by the provider.
 * @param {string} code Canonical scheme code.
 * @param {number} now Evaluation clock in epoch milliseconds.
 * @returns {boolean} Whether the record can be retained for future local reads.
 */
function isRetainableNav(value, code, now) {
  const receipt = value?.receipt;
  if (!value || canonicalFundCode(code) !== code || canonicalFundCode(value.schemeCode) !== code ||
      typeof value.schemeName !== 'string' || !value.schemeName.trim() ||
      !Number.isFinite(value.nav) || value.nav <= 0 ||
      !isSourceClock(value.date, 'day') || value.date > getIstDayKey(now) ||
      value.date < getIstDayKey(now - NAV_RETENTION_MS) ||
      !Number.isFinite(value.checkedAt) || value.checkedAt > now || now - value.checkedAt >= NAV_RETENTION_MS ||
      receipt?.sourceId !== 'mfapi' || receipt.state !== 'READY' ||
      receipt.providerAsOf !== value.date || receipt.transportStatus !== 200 || !receipt.requestedAt ||
      !receipt.checkedAt || Date.parse(receipt.checkedAt) > now ||
      now - Date.parse(receipt.checkedAt) >= NAV_RETENTION_MS ||
      !validateSourceReceipt(receipt).ok) return false;
  const pathname = new URL(receipt.originalUrl).pathname;
  return (pathname === '/mf/' + code || pathname === '/mf/' + code + '/latest') &&
    JSON.stringify(value).length <= MAX_NAV_RECORD_LENGTH;
}

function limitRetainedNav(records, now) {
  return Object.fromEntries(Object.entries(records)
    .filter(([code, value]) => isRetainableNav(value, code, now))
    .sort(([, a], [, b]) => b.checkedAt - a.checkedAt)
    .slice(0, MAX_SAVED_FUNDS));
}

/**
 * Sanitizes CSV cell against formula injection.
 * @param {string|number} value 
 * @returns {string}
 */
export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '""';
  const str = String(value);

  let safeStr = str;
  if (FORMULA_START_REGEX.test(safeStr)) {
    safeStr = "'" + safeStr;
  }

  if (/[",\n\r]/.test(safeStr) || safeStr.startsWith("'")) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

/**
 * Unescapes CSV cell and strips leading formula escape quote if present.
 * @param {string} cell 
 * @returns {string}
 */
export function desanitizeCsvCell(cell) {
  if (cell === null || cell === undefined) return '';
  let str = String(cell).trim();

  if (str.startsWith('"') && str.endsWith('"') && str.length >= 2) {
    str = str.slice(1, -1).replace(/""/g, '"');
  }

  if (str.startsWith("'") && FORMULA_START_REGEX.test(str.slice(1))) {
    str = str.slice(1);
  }

  return str.trim();
}

class FundStore {
  constructor() {
    this.listeners = new Set();
    this.state = null;
    this.cachedSnapshot = null;

    this.inflightRequests = new Map();
    this.cacheGeneration = 0;
    this.navClearedAt = 0;
    this.cacheChannel = null;
    try {
      if (typeof window !== 'undefined' && typeof window.BroadcastChannel === 'function') {
        const channel = new window.BroadcastChannel('newsapp.market-fund-cache');
        channel.addEventListener('message', this.handleRemoteCacheCleared);
        this.cacheChannel = channel;
      }
    } catch {
      // Restricted browser contexts can still receive storage invalidation events.
    }
    this.init();
  }

  init() {
    const savedFunds = this.loadSavedFundsFromStorage();
    this.savedCodesBase=[...savedFunds];
    const historyCache = this.loadHistoryCacheFromStorage();
    this.cacheGeneration += 1;
    this.inflightRequests.clear();
    this.retainedNav = this.loadRetainedNav(Date.now());

    this.state = {
      savedCodes: savedFunds,
      navByCode: {}, // code -> { status: 'idle'|'loading'|'ready'|'error'|'cooldown', value?: object, error?: string }
      historyCache: historyCache.schemes || {},
      windowHistoryByCode: {},
      selectedCode: savedFunds[0] || null,
      cooldownUntil: 0,
      storageWarning: null,
      revision: 1
    };

    this.cachedSnapshot = Object.freeze({ ...this.state });

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.handleStorageEvent);
      window.addEventListener('newsapp:cache-cleared', this.handleCacheCleared);
    }
  }

  handleStorageEvent = (event) => {
    if (event.key === null || (!this.cacheChannel && event.newValue === null &&
        [FUND_NAV_STORAGE_KEY, FUND_HISTORY_STORAGE_KEY].includes(event.key))) {
      this.invalidateNavCache(this.navClearedAt);
      return;
    }
    if (event.key === FUND_NAV_STORAGE_KEY && event.newValue !== null) {
      this.retainedNav = this.loadRetainedNav(Date.now());
      this.updateSnapshot();
    }
    if (event.key === SAVED_FUNDS_STORAGE_KEY && event.newValue) {
      try {
        const planned = planLegacySavedFunds(JSON.parse(event.newValue));
        if (JSON.stringify(planned.codes) !== JSON.stringify(this.state.savedCodes)) {
          // Do not discard session-only edits when a remote storage event arrives.
          if(this.savedCodesBase&&JSON.stringify(this.state.savedCodes)!==JSON.stringify(this.savedCodesBase))return;
          this.savedCodesBase=[...planned.codes];
          this.state.savedCodes = planned.codes;
          if(!planned.codes.includes(this.state.selectedCode))this.state.selectedCode=planned.codes[0]||null;
          this.updateSnapshot();
        }
      } catch {
        // Keep the current watchlist if another tab wrote an unreadable record.
      }
    }
  };

  handleCacheCleared = (event) => {
    if (!['nav', 'all'].includes(event.detail?.target)) return;
    const purgedAt = Date.parse(event.detail?.purgedAt);
    const clearedAt = Number.isFinite(purgedAt) ? purgedAt : Date.now();
    this.invalidateNavCache(clearedAt);
    this.cacheChannel?.postMessage(clearedAt);
  };

  handleRemoteCacheCleared = (event) => {
    if (Number.isFinite(event.data) && event.data > this.navClearedAt && event.data <= Date.now()) {
      this.invalidateNavCache(event.data);
    }
  };

  invalidateNavCache(clearedAt) {
    this.cacheGeneration += 1;
    this.navClearedAt = Math.max(this.navClearedAt, clearedAt);
    this.inflightRequests.clear();
    this.retainedNav = this.loadRetainedNav(Date.now());
    this.state.navByCode = {};
    this.state.historyCache = {};
    this.state.windowHistoryByCode = {};
    this.updateSnapshot();
  }

  loadRetainedNav(now) {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(FUND_NAV_STORAGE_KEY);
      if (!raw || raw.length > MAX_SAVED_FUNDS * (MAX_NAV_RECORD_LENGTH + 32)) return {};
      const parsed = JSON.parse(raw);
      if (parsed?.schemaVersion !== 1 || !Array.isArray(parsed.entries)) return {};
      const entries = Object.entries(limitRetainedNav(Object.fromEntries(parsed.entries), now));
      const retained = entries.filter(([, value]) => Date.parse(value.receipt.requestedAt) >= this.navClearedAt);
      // Another tab may have written a pre-clear lookup before receiving the notification.
      if (retained.length < entries.length) this.saveRetainedNav(retained);
      return Object.fromEntries(retained);
    } catch {
      // An unreadable temporary cache can be rebuilt from the next successful check.
      return {};
    }
  }

  retainSuccessfulNav(code, value, now) {
    if (!isRetainableNav(value, code, now) || Date.parse(value.receipt.requestedAt) < this.navClearedAt) return;
    const existing = { ...this.retainedNav, ...this.loadRetainedNav(now) };
    if (existing[code]?.date > value.date ||
        (existing[code]?.date === value.date && (existing[code].nav !== value.nav || existing[code].checkedAt > value.checkedAt))) return;
    this.retainedNav = limitRetainedNav({ ...existing, [code]: value }, now);
    this.saveRetainedNav(Object.entries(this.retainedNav));
  }

  saveRetainedNav(entries) {
    if (typeof window === 'undefined') return;
    try {
      if (entries.length === 0) window.localStorage.removeItem(FUND_NAV_STORAGE_KEY);
      else window.localStorage.setItem(FUND_NAV_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, entries }));
    } catch (error) {
      if (this.state) this.state.storageWarning = 'Unable to persist recent fund NAVs: ' + error.message;
    }
  }

  loadSavedFundsFromStorage() {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    try {
      const raw = window.localStorage.getItem(SAVED_FUNDS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const planned = planLegacySavedFunds(parsed);
      return planned.codes;
    } catch {
      return [];
    }
  }

  runOwnedSavedMutation(task){return runMarketWrite(SAVED_FUNDS_STORAGE_KEY,task);}

  saveSavedFundsToStorage(codes) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const storage=window.localStorage,raw=storage.getItem(SAVED_FUNDS_STORAGE_KEY);
      const remote=raw===null?[]:JSON.parse(raw);
      if(!Array.isArray(remote)||remote.some(code=>!canonicalFundCode(code)))throw Error('Existing saved funds record is unreadable');
      const normalized=planLegacySavedFunds(remote).codes;
      const next=reconcileSavedKeys(this.savedCodesBase||[],codes,normalized,MAX_SAVED_FUNDS);
      const payload=JSON.stringify(next);
      if(storage.getItem(SAVED_FUNDS_STORAGE_KEY)!==raw)throw Error('Another tab changed saved funds while saving');
      storage.setItem(SAVED_FUNDS_STORAGE_KEY,payload);
      if(storage.getItem(SAVED_FUNDS_STORAGE_KEY)!==payload)throw Error('Another tab changed saved funds while saving');
      this.savedCodesBase=[...next];this.state.savedCodes=next;
      if(!next.includes(this.state.selectedCode))this.state.selectedCode=next[0]||null;
      this.state.storageWarning=null;
    } catch (err) {
      let recovered=null;try{recovered=retainMarketConflict(window.localStorage,SAVED_FUNDS_STORAGE_KEY,{schemaVersion:1,savedCodes:codes});}catch{/* Session state is retained when recovery storage is unavailable. */}
      this.state.storageWarning = 'Saved fund edit retained '+(recovered?'in local recovery and this session: ':'for this session: ')+err.message;
    }
  }

  loadHistoryCacheFromStorage() {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { schemaVersion: 1, schemes: {} };
    }
    try {
      const raw = window.localStorage.getItem(FUND_HISTORY_STORAGE_KEY);
      if (!raw) return { schemaVersion: 1, schemes: {} };
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.schemaVersion !== 1 || typeof parsed.schemes !== 'object') {
        throw new Error('Invalid history cache schema');
      }
      return parsed;
    } catch {
      // Preserve corrupt history safely in backup key without wiping
      try {
        const raw = window.localStorage.getItem(FUND_HISTORY_STORAGE_KEY);
        if (raw) {
          const corruptBackupKey = `${FUND_HISTORY_STORAGE_KEY}.corrupt.${Date.now()}`;
          window.localStorage.setItem(corruptBackupKey, raw);
        }
      } catch {
        // Fall through
      }
      return { schemaVersion: 1, schemes: {} };
    }
  }

  saveHistoryCacheToStorage(schemes) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      // Prune schemes if > MAX_HISTORY_SCHEMES
      const entries = Object.entries(schemes).sort((a, b) => (b[1].checkedAt || 0) - (a[1].checkedAt || 0));
      const prunedEntries = entries.slice(0, MAX_HISTORY_SCHEMES);
      const prunedSchemes = Object.fromEntries(prunedEntries);

      const payload = JSON.stringify({
        schemaVersion: 1,
        lastPrunedAt: new Date().toISOString(),
        schemes: prunedSchemes
      });
      window.localStorage.setItem(FUND_HISTORY_STORAGE_KEY, payload);
    } catch (err) {
      this.state.storageWarning = `Unable to persist fund history cache: ${err.message}`;
    }
  }

  updateSnapshot() {
    this.cachedSnapshot = Object.freeze({
      ...this.state,
      savedCodes: [...this.state.savedCodes],
      navByCode: { ...this.state.navByCode },
      historyCache: { ...this.state.historyCache },
      windowHistoryByCode: { ...this.state.windowHistoryByCode }
    });
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => {
    return this.cachedSnapshot;
  };

  getServerSnapshot = () => {
    return this.cachedSnapshot;
  };

  // Saved funds actions
  saveFund(code) {
    const canonical = canonicalFundCode(code);
    if (!canonical) {
      return { ok: false, error: 'Invalid fund scheme code' };
    }

    if (this.state.savedCodes.includes(canonical)) {
      return { ok: true, alreadySaved: true };
    }

    if (this.state.savedCodes.length >= MAX_SAVED_FUNDS) {
      return { ok: false, error: `Maximum of ${MAX_SAVED_FUNDS} saved funds reached` };
    }

    const nextCodes = [...this.state.savedCodes, canonical];
    this.state.savedCodes = nextCodes;
    this.state.revision += 1;
    this.saveSavedFundsToStorage(nextCodes);
    this.updateSnapshot();

    return { ok: true, code: canonical };
  }

  removeFund(code) {
    const canonical = canonicalFundCode(code);
    if (!canonical) return { ok: false, error: 'Invalid code' };

    const nextCodes = this.state.savedCodes.filter(c => c !== canonical);
    this.state.savedCodes = nextCodes;
    this.state.revision += 1;

    if (this.state.selectedCode === canonical) {
      this.state.selectedCode = nextCodes[0] || null;
    }

    this.saveSavedFundsToStorage(nextCodes);
    this.updateSnapshot();

    return { ok: true };
  }

  selectFund(code) {
    const canonical = canonicalFundCode(code);
    if (!canonical) return;
    this.state.selectedCode = canonical;
    this.updateSnapshot();
  }

  // The provider date, independent of its retrieval clock, orders NAV values.
  newestKnownNav(code, now = Date.now()) {
    const item = this.state.navByCode[code];
    const current = item?.value;
    const retainedInMemory = current?.delivery === 'cache' || item?.status !== 'ready';
    const inMemory = retainedInMemory && current?.receipt?.state === 'READY' &&
      !isRetainableNav(current, code, now) ? null : current;
    const retained = this.retainedNav[code];
    const prior = isRetainableNav(retained, code, now) && (!inMemory || retained.date > inMemory.date)
      ? { ...retained, delivery: 'cache' } : inMemory;
    const history = this.state.historyCache[code];
    const embeddedCode = history?.schemeCode;
    const historyDate = normalizeDateToIso(history?.latestDate);
    const nav = Number(history?.latestNav);
    if (history?.delivery === 'imported' ||
        (history?.fullHistoryVerified === false && history?.cacheOrigin !== 'provider-fetch') ||
        (embeddedCode != null && canonicalFundCode(embeddedCode) !== code) ||
        !historyDate || historyDate > getIstDayKey(now) || historyDate < getIstDayKey(now - NAV_RETENTION_MS) ||
        !Number.isFinite(nav) || nav <= 0 || !Number.isFinite(history.checkedAt) ||
        history.checkedAt < 0 || history.checkedAt > now || now - history.checkedAt >= NAV_RETENTION_MS ||
        (prior && prior.date >= historyDate)) {
      return prior || null;
    }
    return {
      schemeCode: code,
      schemeName: history.schemeName,
      category: history.category,
      fundHouse: history.fundHouse,
      plan: history.plan,
      option: history.option,
      isIdcw: history.isIdcw,
      nav,
      date: historyDate,
      rawDate: historyDate,
      delivery: 'cache',
      receipt: history.receipt,
      checkedAt: history.checkedAt
    };
  }

  readCachedNav(code, now = Date.now()) {
    const canonical = canonicalFundCode(code);
    if (!canonical) return null;

    const item = this.state.navByCode[canonical];
    if (item?.status === 'error' || item?.status === 'cooldown') return null;
    const value = this.newestKnownNav(canonical, now);
    const checkedAt = value?.checkedAt;
    if (!Number.isFinite(checkedAt) || checkedAt < 0 || checkedAt > now ||
        getIstDayKey(checkedAt) !== getIstDayKey(now)) return null;
    return { ...value, delivery: 'cache' };
  }

  // Network Fetch with request coalescing and concurrency limit
  async fetchSchemeNav(code, { force = false, signal } = {}) {
    signal?.throwIfAborted();
    const canonical = canonicalFundCode(code);
    if (!canonical) {
      throw new Error(`Invalid scheme code format: ${code}`);
    }

    // Coalesce manual and ordinary checks for this scheme.
    if (this.inflightRequests.has(canonical)) {
      return this.inflightRequests.get(canonical);
    }

    // Check the same-day cache if not forcing.
    if (!force) {
      const cached = this.readCachedNav(canonical);
      if (cached) {
        this.state.navByCode[canonical] = { status: 'ready', value: cached };
        this.updateSnapshot();
        publishInstrumentView(fundScope(canonical),'fund-nav',()=>fundNavReceipt(canonical,cached,'ready'));
        return cached;
      }
    }

    const startedAt = Date.now();
    const generation = this.cacheGeneration;
    const previous = this.newestKnownNav(canonical, startedAt);
    const finish=beginInstrument(fundScope(canonical),'fund-nav');

    // Mark loading and preserve the latest known observation.
    this.state.navByCode[canonical] = {
      value: previous,
      status: 'loading'
    };
    this.updateSnapshot();

    const fetchPromise = (async () => {
      try {
        const item = await fundClient.fetchLatestNav(canonical, { signal, notBefore: previous?.date });
        if (generation !== this.cacheGeneration) throw new Error('NAV cache cleared during lookup');
        signal?.throwIfAborted();
        const known = this.newestKnownNav(canonical);
        if (known?.date > item.date || (known?.date === item.date && known.nav !== item.nav)) {
          throw new Error('MFapi returned an older NAV observation or conflicting same-date value');
        }
        recordMarketSourceReceipt(item.receipt);
        this.retainSuccessfulNav(canonical, item, Date.now());
        this.state.navByCode[canonical] = { status: 'ready', value: item };
        this.updateSnapshot();
        finish(()=>fundNavReceipt(canonical,item,'ready'));
        return item;
      } catch (err) {
        if (generation !== this.cacheGeneration) {finish({outcome:'superseded',reasonCodes:['APP-10']});throw err;}
        if (signal?.aborted || err?.name === 'AbortError') {
          finish({outcome:'cancelled'});
          this.state.navByCode[canonical] = previous ? { status: 'ready', value: previous } : { status: 'idle' };
          this.updateSnapshot();
          throw err;
        }
        recordMarketSourceFailure('mfapi', err, startedAt);
        const isCooldown = err.status === 429 || fundClient.isCoolingDown();
        const status = isCooldown ? 'cooldown' : 'error';
        const errorMsg = err.message || 'NAV fetch failed';
        // Retain the last observation with its original source date; a failed
        // network check must not erase historical evidence or mark it fresh.
        const previous = this.newestKnownNav(canonical);
        this.state.navByCode[canonical] = {
          status,
          error: errorMsg,
          ...(previous ? { value: previous } : {})
        };
        this.updateSnapshot();
        finish(()=>fundNavReceipt(canonical,previous,status));
        throw err;
      } finally {
        if (generation === this.cacheGeneration) this.inflightRequests.delete(canonical);
      }
    })();

    if (generation === this.cacheGeneration) this.inflightRequests.set(canonical, fetchPromise);
    return fetchPromise;
  }

  // Fetch full history series for research & charting
  async fetchSchemeHistory(code, options = {}) {
    const { force = false, signal } = typeof options === 'boolean' ? { force: options } : (options || {});
    const canonical = canonicalFundCode(code);
    if (!canonical) throw new Error(`Invalid scheme code: ${code}`);

    const now = Date.now();
    const existing = this.state.historyCache[canonical];

    // Check same-day cache
    if (!force && existing && existing.checkedAt) {
      if (
        now - existing.checkedAt < ONE_DAY_MS &&
        getIstDayKey(existing.checkedAt) === getIstDayKey(now) &&
        Array.isArray(existing.observations) &&
        existing.observations.length > 0
      ) {
        publishInstrumentView(fundScope(canonical,true),'fund-history',()=>fundHistoryReceipt(canonical,existing));
        return existing;
      }
    }

    const generation = this.cacheGeneration;
    const finish=beginInstrument(fundScope(canonical,true),'fund-history');
    let history;
    try {
      history = await fundClient.fetchFundHistory(canonical, { signal, now });
      if (generation !== this.cacheGeneration) throw new Error('NAV cache cleared during lookup');
      const retained=this.state.historyCache[canonical];
      if(retained?.lastCachedDate && history.lastCachedDate<retained.lastCachedDate)
        throw new Error('Provider history regressed; retained newer observations');
      const nextByDate=new Map(history.observations.map(row=>[row.date,row.nav]));
      if(retained?.receipt && retained?.observations?.some(row=>row.date>=history.firstCachedDate &&
        row.date<=history.lastCachedDate && nextByDate.get(row.date)!==row.nav))
        throw new Error('Provider history changed or removed previously verified observations; retained prior history pending source reconciliation');
      recordMarketSourceReceipt(history.receipt);
    } catch (err) {
      if (generation === this.cacheGeneration) recordMarketSourceFailure('mfapi', err, now);
      finish(()=>generation!==this.cacheGeneration?{outcome:'superseded'}:signal?.aborted?{outcome:'cancelled'}:fundHistoryReceipt(canonical,null,true));
      throw err;
    }

    const nextCache = { ...this.state.historyCache, [canonical]: { ...history, cacheOrigin: 'provider-fetch' } };
    this.state.historyCache = nextCache;
    this.state.revision += 1;
    this.saveHistoryCacheToStorage(nextCache);
    this.updateSnapshot();
    finish(()=>fundHistoryReceipt(canonical,history));

    return history;
  }

  /**
   * Queries the bounded 14-day dated window on MFapi and updates latest known NAV
   * without clobbering multi-year full history already cached in historyCache.
   */
  async fetchSchemeWindowHistory(code, { days = 14, force = true, signal } = {}) {
    const canonical = canonicalFundCode(code);
    if (!canonical) throw new Error(`Invalid scheme code: ${code}`);

    const now = Date.now();
    const range = fundNavDateWindow(now, days);
    const existingWindow = this.state.windowHistoryByCode?.[canonical];
    if (!force && existingWindow?.checkedAt &&
        existingWindow.windowStart === range.windowStart && existingWindow.windowEnd === range.windowEnd &&
        now >= existingWindow.checkedAt && now - existingWindow.checkedAt < ONE_DAY_MS) {
      return existingWindow;
    }

    const generation = this.cacheGeneration;
    let result;
    try {
      result = await fundClient.fetchWindowHistory(canonical, { days, signal, now });
    } catch (error) {
      if (!signal?.aborted && error?.name !== 'AbortError' && generation === this.cacheGeneration) {
        recordMarketSourceFailure('mfapi', error, now);
      }
      throw error;
    }

    if (signal?.aborted) signal.throwIfAborted();
    if (generation !== this.cacheGeneration) throw new Error('NAV cache cleared during lookup');
    recordMarketSourceReceipt(result.receipt);

    const priorNav = this.newestKnownNav(canonical, Date.now());
    if (!priorNav || result.date > priorNav.date) {
      // Keep the bounded series separate; only one dated NAV belongs in the
      // existing latest-NAV cache and its persisted record limit.
      const latest = { ...result };
      delete latest.observations;
      this.retainSuccessfulNav(canonical, latest, Date.now());
      this.state.navByCode = {
        ...this.state.navByCode,
        [canonical]: { status: 'ready', value: latest },
      };
    }

    this.state.windowHistoryByCode = {
      ...this.state.windowHistoryByCode,
      [canonical]: result,
    };
    this.state.revision += 1;
    this.updateSnapshot();
    return result;
  }

  // Batch loading saved funds with maximum concurrency of 3
  async batchFetchSaved(codes = null, { force = false, signal } = {}) {
    const targetCodes = codes || this.state.savedCodes;
    const list = planLegacySavedFunds(targetCodes).codes;
    if (list.length === 0) return { total: 0, completed: 0 };

    const generation = this.cacheGeneration;
    let nextIdx = 0;
    let completed = 0;
    let hasCooldown = false;

    const worker = async () => {
      while (generation === this.cacheGeneration && nextIdx < list.length && !signal?.aborted && !hasCooldown) {
        const code = list[nextIdx++];
        try {
          await this.fetchSchemeNav(code, { force, signal });
          completed += 1;
        } catch (err) {
          if (err.status === 429) {
            hasCooldown = true;
          }
        }
      }
    };

    const workerCount = Math.min(MAX_CONCURRENT_REQUESTS, list.length);
    const workers = Array.from({ length: workerCount }, () => worker());
    await Promise.all(workers);

    return { total: list.length, completed, cooldown: hasCooldown };
  }

  /** Hydrates saved schemes silently on Overview/Funds mount without breaching cooldowns. */
  async hydrateSavedFunds({ signal } = {}) {
    if (!this.state.savedCodes.length || fundClient.isCoolingDown()) {
      return { total: this.state.savedCodes.length, completed: 0, skipped: true };
    }
    return this.batchFetchSaved(this.state.savedCodes, { force: false, signal });
  }

  // Export / Import
  exportJson() {
    return JSON.stringify({
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      savedCodes: this.state.savedCodes,
      historyCache: this.state.historyCache
    }, null, 2);
  }

  importJson(jsonString, mode = 'REPLACE') {
    let parsed;
    try {
      parsed = JSON.parse(jsonString);
    } catch (e) {
      return { ok: false, errors: [`JSON Parse error: ${e.message}`] };
    }

    if (!parsed || parsed.schemaVersion !== 1) {
      return { ok: false, errors: ['Unsupported schema version. Expected version 1.'] };
    }

    const planned = planLegacySavedFunds(parsed.savedCodes || []);
    if (planned.codes.length === 0 && !parsed.historyCache) {
      return { ok: false, errors: ['No valid fund codes or history found in payload'] };
    }

    let nextCodes;
    if (mode === 'REPLACE') {
      nextCodes = planned.codes;
    } else {
      // MERGE
      const combined = [...this.state.savedCodes, ...planned.codes];
      nextCodes = planLegacySavedFunds(combined).codes;
    }

    // Merge history cache
    const incomingSchemes = (parsed.historyCache && typeof parsed.historyCache === 'object')
      ? parsed.historyCache
      : {};

    const cleanSchemes = {};
    for (const [code, val] of Object.entries(incomingSchemes)) {
      const c = canonicalFundCode(code);
      if (c && val && Array.isArray(val.observations)) {
        const sortedObs = sanitizeAndSortNavHistory(val.observations);
        cleanSchemes[c] = {
          ...val,
          schemeCode: c,
          observations: sortedObs.slice(-MAX_OBSERVATIONS_PER_SCHEME),
          truncated: sortedObs.length > MAX_OBSERVATIONS_PER_SCHEME || val.truncated === true,
          fullHistoryVerified: false,
          delivery: 'imported',
          cacheOrigin: 'imported-file',
          receipt: null,
          checkedAt: val.checkedAt || Date.now()
        };
      }
    }

    const nextHistory = mode === 'REPLACE'
      ? cleanSchemes
      : { ...this.state.historyCache, ...cleanSchemes };

    this.state.savedCodes = nextCodes;
    this.state.historyCache = nextHistory;
    this.state.revision += 1;

    this.saveSavedFundsToStorage(nextCodes);
    this.saveHistoryCacheToStorage(nextHistory);
    this.updateSnapshot();

    return { ok: true, importedCount: nextCodes.length };
  }

  // CSV Export with formula injection sanitization
  exportCsv() {
    const lines = [
      '# NewsnWeather Mutual Funds Export - Scheme watchlist and cached metrics',
      'SchemeCode,SchemeName,Category,Plan,Option,LatestNAV,NAVDate,CheckedAt'
    ];

    for (const code of this.state.savedCodes) {
      const navItem = this.newestKnownNav(code);
      const row = [
        sanitizeCsvCell(code),
        sanitizeCsvCell(navItem?.schemeName || `Scheme ${code}`),
        sanitizeCsvCell(navItem?.category || 'Mutual Fund'),
        sanitizeCsvCell(navItem?.plan || 'Direct'),
        sanitizeCsvCell(navItem?.option || 'Growth'),
        sanitizeCsvCell(navItem?.nav ?? ''),
        sanitizeCsvCell(navItem?.date ?? ''),
        sanitizeCsvCell(navItem?.checkedAt ? new Date(navItem.checkedAt).toISOString() : '')
      ];
      lines.push(row.join(','));
    }

    return lines.join('\n');
  }

  importCsv(csvString, mode = 'APPEND') {
    if (!csvString || typeof csvString !== 'string') {
      return { ok: false, errors: ['CSV content is empty'] };
    }

    const lines = csvString.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0 && !l.startsWith('#'));
    if (lines.length < 2) {
      return { ok: false, errors: ['CSV must contain header row and at least one scheme code'] };
    }

    const header = lines[0].split(',').map(h => desanitizeCsvCell(h).toLowerCase());
    const codeIdx = header.findIndex(h => h.includes('code'));
    if (codeIdx === -1) {
      return { ok: false, errors: ['CSV missing SchemeCode column'] };
    }

    const extractedCodes = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = lines[i].split(',');
      const rawCode = desanitizeCsvCell(cells[codeIdx]);
      const valid = canonicalFundCode(rawCode);
      if (valid) {
        extractedCodes.push(valid);
      }
    }

    if (extractedCodes.length === 0) {
      return { ok: false, errors: ['No valid fund scheme codes found in CSV'] };
    }

    let nextCodes;
    if (mode === 'REPLACE') {
      nextCodes = planLegacySavedFunds(extractedCodes).codes;
    } else {
      nextCodes = planLegacySavedFunds([...this.state.savedCodes, ...extractedCodes]).codes;
    }

    this.state.savedCodes = nextCodes;
    this.state.revision += 1;
    this.saveSavedFundsToStorage(nextCodes);
    this.updateSnapshot();

    return { ok: true, importedCount: nextCodes.length };
  }
}

export const fundStore = new FundStore();

export function useFundStore() {
  const state = useSyncExternalStore(
    fundStore.subscribe,
    fundStore.getSnapshot,
    fundStore.getServerSnapshot
  );

  return {
    state,
    actions: fundStore
  };
}
