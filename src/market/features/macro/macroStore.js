import { qualifiedRetainedFxReceipt } from './fxRetainedReceipt.js';
/**
 * NewsnWeather Market Desk R2.1 - WP-06 Unified Currency and Macro Store
 * Manages dated currency references and their browser-local cache.
 * ECB-based INR references fall back to the same daily fixing through other deliveries.
 */

import { useSyncExternalStore } from 'react';
import { FRANKFURTER_SOURCE_ID, frankfurterHistoryUrl, fxClient } from './fxClient.js';
import {
  ECB_FX_SOURCE_ID, ecbUsdInrHistoryUrl, fetchEcbInrReference, fetchEcbUsdInr, fetchEcbUsdInrHistory
} from './ecbFxReference.js';
import { fetchAllRatesTodayInr } from './ecbFxDeliveries.js';
import { fetchCurrencyApiRate } from './currencyApiClient.js';
import {
  ALL_RATES_TODAY_FX_SOURCE_ID,
  CURRENCY_API_JSDELIVR_SOURCE_ID,
  CURRENCY_API_PAGES_SOURCE_ID,
  ECB_INR_REFERENCE_BASES
} from '../../registry/sourceRegistry.js';
import {
  AUTOMATIC_FX_REFERENCE_PAIRS, ECB_HISTORY_DELIVERY_SOURCES, ECB_LATEST_DELIVERY_SOURCES,
  FX_RATE_CACHE_KEYS, OMR_LATEST_DELIVERY_SOURCES, USD_PER_OMR_PEG, getFxRateCacheKey, subtractCalendarDays
} from './fxMath.js';
import { evaluateEcbFxObservation, evaluateFxRateObservation } from './fxFreshness.js';
import { recordMarketSourceReceipt, recordMarketSourceFailure, recordMarketSourceObservation } from '../health/marketSourceRecorder.js';
import {beginFxObservation,fxOutputReceipt} from '../health/fxObservability.js';

export const OMR_INR_STORAGE_KEY = getFxRateCacheKey('OMR', 'INR');
export const USD_INR_STORAGE_KEY = getFxRateCacheKey('USD', 'INR');
const ECB_CACHE_KEYS = AUTOMATIC_FX_REFERENCE_PAIRS.map(([base, quote]) => getFxRateCacheKey(base, quote));

const RETAINED_RATE_MS = 7 * 86400000;

/** Keeps the ECB reference basis and the provider that delivered it visible. */
export function formatFxReferenceSource(rate) {
  if (rate?.deliverySource === CURRENCY_API_PAGES_SOURCE_ID) return 'Currency API · Cloudflare Pages';
  if (rate?.deliverySource === CURRENCY_API_JSDELIVR_SOURCE_ID) return 'Currency API · jsDelivr CDN';
  const basis = rate.base === 'EUR' ? 'ECB reference' : 'ECB-derived cross';
  if (rate.deliverySource === ECB_FX_SOURCE_ID) return basis + ' · ECB Data API';
  if (rate?.base === 'OMR' && rate?.referenceProvider !== 'ecb') return 'Frankfurter blended reference';
  return rate.referenceProvider === 'ecb' ? basis + ' via Frankfurter' : 'Frankfurter blended reference';
}

function hasAuthorizedReferenceProvider(key, observation) {
  return !ECB_CACHE_KEYS.includes(key) || observation?.referenceProvider === 'ecb';
}

function reportReferenceFailure(sourceId, error, startedAt, signal) {
  signal?.throwIfAborted();
  if (error?.name === 'AbortError') throw error;
  recordMarketSourceFailure(sourceId, error, startedAt);
}

function qualifyLatestEcb(result, base, retained, now) {
  const pair = base + '/INR';
  if (result?.referenceProvider !== 'ecb' || result.payload?.referenceProvider !== 'ecb') {
    throw new Error(pair + ' requires an ECB-derived reference');
  }
  const classification = evaluateEcbFxObservation(result.date, now);
  if (!classification || result.base !== base || result.quote !== 'INR' || !Number.isFinite(result.rate) ||
      result.rate <= 0 || result.payload.date !== result.date || result.payload.rate !== result.rate ||
      result.payload.base !== base || result.payload.quote !== 'INR' ||
      !Number.isSafeInteger(result.checkedAt) || result.checkedAt <= 0 || result.checkedAt > now) {
    throw new Error('Invalid ' + pair + ' reference observation');
  }
  if (retained?.date > result.date || (retained?.date === result.date && retained.rate !== result.rate)) throw new Error('The provider returned an older or conflicting same-date observation');
  return { ...result, ...classification };
}

function recoverVerifiedEcb(result, prior) {
  const retained = prior?.date === result.date ? prior : result;
  return { ...retained, ...evaluateEcbFxObservation(retained.date), recovered: true, stale: true };
}

function newerVerifiedEcb(result, other) {
  if (other && (!result || other.date > result.date || (other.date === result.date && other.rate === result.rate && other.checkedAt > result.checkedAt))) {
    return other;
  }
  return result;
}

/** Retain the newest verified fixing while advancing past a missed publication. */
async function fetchLatestReference(base, quote, signal, retained) {
  if (quote !== 'INR' || !ECB_INR_REFERENCE_BASES.includes(base)) {
    const deliveries = {
      frankfurter: () => fxClient.fetchLatestRate(base, quote, { signal }),
      [CURRENCY_API_PAGES_SOURCE_ID]: now => fetchCurrencyApiRate(base, quote, {
        sourceId: CURRENCY_API_PAGES_SOURCE_ID, signal, now
      }),
      [CURRENCY_API_JSDELIVR_SOURCE_ID]: now => fetchCurrencyApiRate(base, quote, {
        sourceId: CURRENCY_API_JSDELIVR_SOURCE_ID, signal, now
      })
    };
    let best = null;
    let firstError = null;
    for (let index = 0; index < OMR_LATEST_DELIVERY_SOURCES.length; index++) {
      const sourceId = OMR_LATEST_DELIVERY_SOURCES[index];
      const startedAt = Date.now();
      try {
        signal?.throwIfAborted();
        const result = await deliveries[sourceId](startedAt);
        signal?.throwIfAborted();
        if (retained?.date > result.date || (retained?.date === result.date && retained.rate !== result.rate)) throw new Error('The provider returned an older or conflicting same-date observation');
        const candidate = {
          ...result,
          deliverySource: result.deliverySource || sourceId,
          deliveryTier: index + 1
        };
        if (candidate.freshness !== 'EXPIRED') {
          return candidate;
        }
        if (!best || candidate.date > best.date) best = candidate;
      } catch (error) {
        reportReferenceFailure(sourceId, error, startedAt, signal);
        firstError ??= error;
      }
    }
    if (best) return best;
    throw firstError ?? new Error(`${base}/${quote} reference unavailable`);
  }

  const deliveries = {
    [FRANKFURTER_SOURCE_ID]: now => fxClient.fetchLatestRate(base, quote, { signal, now }),
    [ECB_FX_SOURCE_ID]: now => base === 'USD'
      ? fetchEcbUsdInr({ signal, fetchImpl: fetch, now })
      : fetchEcbInrReference(base, { signal, fetchImpl: fetch, now }),
    [ALL_RATES_TODAY_FX_SOURCE_ID]: now => fetchAllRatesTodayInr(base, { signal, now })
  };
  let best;
  let firstError;
  for (let index = 0; index < ECB_LATEST_DELIVERY_SOURCES.length; index++) {
    const sourceId = ECB_LATEST_DELIVERY_SOURCES[index];
    const startedAt = Date.now();
    try {
      signal?.throwIfAborted();
      const result = qualifyLatestEcb(await deliveries[sourceId](startedAt), base, retained, Date.now());
      signal?.throwIfAborted();
      if (result.receipt) {
        recordMarketSourceReceipt(result.missedExpectedFixings === 0
          ? result.receipt
          : { ...result.receipt, reasonCode: 'ECB_FIXING_MISSED' });
      }
      if (result.missedExpectedFixings === 0) {
        const resolved = sourceId !== FRANKFURTER_SOURCE_ID && retained?.date === result.date
          ? recoverVerifiedEcb(result, retained)
          : result;
        return { ...resolved, deliveryTier: index + 1 };
      }
      if (!best || result.date > best.date) best = { ...result, deliveryTier: index + 1 };
    } catch (error) {
      reportReferenceFailure(sourceId, error, startedAt, signal);
      firstError ??= error;
    }
  }

  if (best) return recoverVerifiedEcb(best, retained);
  throw firstError ?? new Error(base + '/INR reference unavailable');
}

/** Loads the existing history from the provider appropriate to the chart pair. */
async function fetchReferenceHistory(base, quote, startDate, endDate, signal, requestedAt) {
  const isEcb = base === 'USD' && quote === 'INR';
  const fetchFrankfurterHistory = async () => ({
    series: await fxClient.fetchRateHistory(startDate, endDate, base, quote, { signal }),
    sourceUrl: frankfurterHistoryUrl(startDate, endDate, base, quote)
  });
  if (!isEcb) {
    if (base === 'OMR' && quote === 'INR') {
      const omrDeliveries = [
        {
          id: FRANKFURTER_SOURCE_ID,
          run: async () => ({ ...await fetchFrankfurterHistory(), pegDerived: false, deliveryTier: 1 })
        },
        {
          id: ECB_FX_SOURCE_ID,
          run: async () => {
            const usdSeries = await fetchEcbUsdInrHistory(startDate, endDate, {
              signal, fetchImpl: fetch, now: requestedAt
            });
            return {
              series: usdSeries.map(pt => ({ date: pt.date, rate: pt.rate * USD_PER_OMR_PEG })),
              sourceUrl: ecbUsdInrHistoryUrl(startDate, endDate),
              pegDerived: true,
              deliveryTier: 2
            };
          }
        },
        {
          id: FRANKFURTER_SOURCE_ID,
          run: async () => {
            const usdSeries = await fxClient.fetchRateHistory(startDate, endDate, 'USD', 'INR', { signal });
            return {
              series: usdSeries.map(pt => ({ date: pt.date, rate: pt.rate * USD_PER_OMR_PEG })),
              sourceUrl: frankfurterHistoryUrl(startDate, endDate, 'USD', 'INR'),
              pegDerived: true,
              deliveryTier: 3
            };
          }
        }
      ];
      let lastError = null;
      for (const delivery of omrDeliveries) {
        try {
          signal?.throwIfAborted();
          const history = { ...await delivery.run(), sourceId: delivery.id };
          signal?.throwIfAborted();
          return history;
        } catch (error) {
          reportReferenceFailure(delivery.id, error, requestedAt, signal);
          lastError = error;
        }
      }
      throw lastError ?? new Error('OMR/INR history unavailable');
    }
    try {
      return { ...await fetchFrankfurterHistory(), sourceId: FRANKFURTER_SOURCE_ID, deliveryTier: 1 };
    } catch (error) {
      reportReferenceFailure(FRANKFURTER_SOURCE_ID, error, requestedAt, signal);
      throw error;
    }
  }

  const deliveries = {
    [ECB_FX_SOURCE_ID]: async () => ({
      series: await fetchEcbUsdInrHistory(startDate, endDate, { signal, fetchImpl: fetch, now: requestedAt }),
      sourceUrl: ecbUsdInrHistoryUrl(startDate, endDate)
    }),
    [FRANKFURTER_SOURCE_ID]: fetchFrankfurterHistory
  };
  let best;
  let lastError;
  for (let index = 0; index < ECB_HISTORY_DELIVERY_SOURCES.length; index++) {
    const sourceId = ECB_HISTORY_DELIVERY_SOURCES[index];
    try {
      signal?.throwIfAborted();
      const history = { ...await deliveries[sourceId](), sourceId, deliveryTier: index + 1 };
      signal?.throwIfAborted();
      const latestDate = history.series.at(-1)?.date;
      const classification = evaluateEcbFxObservation(latestDate);
      if (!classification) throw new Error('USD/INR history has no valid ECB fixing');
      if (classification.missedExpectedFixings === 0) return history;
      if (!best || latestDate > best.series.at(-1).date) best = history;
    } catch (error) {
      reportReferenceFailure(sourceId, error, requestedAt, signal);
      lastError = error;
    }
  }
  if (best) return best;
  throw lastError ?? new Error('USD/INR history unavailable');
}

class MacroStore {
  constructor() {
    this.listeners = new Set();
    this.state = null;
    this.cachedSnapshot = null;
    this.inflightFx = new Map();
    this.inflightHistory = new Map();
    this.pendingRequests = new Set();

    this.init();
    if (typeof window !== 'undefined') {
      window.addEventListener('newsapp:cache-cleared', this.handleCacheCleared);
      window.addEventListener('storage', this.handleStorageEvent);
    }
  }

  init() {
    this.cancelFxRequests();

    const initialRates = {};
    for (const key of FX_RATE_CACHE_KEYS) {
      const cached = this.readStorageCache(key);
      if (cached) initialRates[cached.base + '/' + cached.quote] = { status: 'ready', value: cached };
    }

    this.state = {
      // Rates by pair: 'OMR/INR' -> { status: 'idle'|'loading'|'ready'|'error', value?: object, error?: string }
      ratesByPair: initialRates,
      // Historical series by pair: 'OMR/INR' -> { 7: [...], 30: [...], 90: [...] }
      historyByPair: {},
      historySourcesByPair: {},
      historyLoading: false,
      historyError: null,
      activePair: 'OMR/INR',
      activeHorizonDays: 30,
      revision: 1
    };

    this.updateSnapshot();
  }

  cancelFxRequests() {
    for (const controller of this.pendingRequests) controller.abort();
    this.pendingRequests.clear();
    this.inflightFx.clear();
    this.inflightHistory.clear();
  }

  invalidateFxCache() {
    this.cancelFxRequests();
    this.state.ratesByPair = {};
    this.state.historyByPair = {};
    this.state.historySourcesByPair = {};
    this.state.historyLoading = false;
    this.state.historyError = null;
    this.state.revision += 1;
    this.updateSnapshot();
  }

  handleCacheCleared = (event) => {
    if (['fx', 'all'].includes(event.detail?.target)) this.invalidateFxCache();
  };

  handleStorageEvent = (event) => {
    if (event.newValue === null && [null, ...FX_RATE_CACHE_KEYS].includes(event.key)) {
      this.invalidateFxCache();
    }
  };

  readStorageCache(key) {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.payload || !Number.isFinite(parsed.checkedAt)) {
        return null;
      }

      const { payload, checkedAt } = parsed;
      const receipt=qualifiedRetainedFxReceipt(payload,parsed.receipt);
      if(parsed.receipt&&!receipt)return null;
      const now = Date.now();
      // The cache TTL applies to retrieval, not the provider observation date.
      // Re-evaluate the observation every time a cached rate is read.
      const rate = Number(payload.rate);
      const deliverySource = receipt?.sourceId ?? payload.deliverySource;
      if (deliverySource === ALL_RATES_TODAY_FX_SOURCE_ID) return null;
      const classification = evaluateFxRateObservation(payload, now);
      if (checkedAt >= 0 && checkedAt <= now &&
          now - checkedAt < RETAINED_RATE_MS &&
          Number.isFinite(rate) && rate > 0 &&
          getFxRateCacheKey(payload.base, payload.quote) === key &&
          hasAuthorizedReferenceProvider(key, payload) &&
          classification) {
        return {
          base: payload.base,
          quote: payload.quote,
          rate,
          date: payload.date,
          referenceProvider: payload.referenceProvider === 'ecb' && ECB_CACHE_KEYS.includes(key) ? 'ecb' : null,
          ...(
            (ECB_CACHE_KEYS.includes(key) && deliverySource === ECB_FX_SOURCE_ID) ||
            (key === OMR_INR_STORAGE_KEY &&
              [CURRENCY_API_PAGES_SOURCE_ID, CURRENCY_API_JSDELIVR_SOURCE_ID, FRANKFURTER_SOURCE_ID].includes(deliverySource))
              ? { deliverySource }
              : {}
          ),
          ...classification,
          ...(receipt?{receipt,deliverySource:receipt.sourceId}:{}),
          checkedAt,
          payload
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  writeStorageCache(key, payload, checkedAt = Date.now(), receipt) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      // Backward-compatible optional qualified source receipt.
      const qualified=qualifiedRetainedFxReceipt(payload,receipt);
      const record = JSON.stringify({ payload, checkedAt,...(qualified?{receipt:qualified}:{}) });
      window.localStorage.setItem(key, record);
    } catch {
      // Quota or access error, gracefully ignored
    }
  }

  updateSnapshot() {
    this.cachedSnapshot = Object.freeze({
      ...this.state,
      ratesByPair: { ...this.state.ratesByPair },
      historyByPair: { ...this.state.historyByPair },
      historySourcesByPair: { ...this.state.historySourcesByPair },
      macroByKey: { ...this.state.macroByKey }
    });
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.cachedSnapshot;
  getServerSnapshot = () => this.cachedSnapshot;

  setActivePair(pair) {
    this.state.activePair = pair;
    this.updateSnapshot();
  }

  setActiveCountry(country) {
    this.state.activeCountry = country;
    this.updateSnapshot();
  }

  setActiveHorizonDays(days) {
    this.state.activeHorizonDays = days;
    this.updateSnapshot();
  }

  // Fetch FX Rate on-demand with request coalescing and race protection
  async fetchRate(base = 'OMR', quote = 'INR', { force = false, signal } = {}) {
    signal?.throwIfAborted();
    base = base.toUpperCase();
    quote = quote.toUpperCase();
    const pairKey = base + '/' + quote;
    const storageKey = getFxRateCacheKey(base, quote);
    const isEcb = ECB_CACHE_KEYS.includes(storageKey);

    // Recheck provenance as well as age before using an in-memory observation.
    const existingReady = this.state.ratesByPair[pairKey];
    const qualifiedExisting = hasAuthorizedReferenceProvider(storageKey, existingReady?.value)
      ? existingReady : undefined;
    const retained = isEcb
      ? newerVerifiedEcb(qualifiedExisting?.value, this.readStorageCache(storageKey))
      : qualifiedExisting?.value;
    const freshness = evaluateFxRateObservation(retained);
    if (!force && (qualifiedExisting?.status === 'ready' || !qualifiedExisting) &&
        freshness && (isEcb ? freshness.missedExpectedFixings === 0 : freshness.freshness !== 'EXPIRED')) {
      if (retained !== qualifiedExisting?.value) {
        this.state.ratesByPair[pairKey] = { status: 'ready', value: retained, error: null };
        this.state.revision += 1;
        this.updateSnapshot();
      }
      // A retained read may inform current dated-output health, but must not
      // count as a new provider attempt or clear an acquisition incident.
      const cachedObservation=beginFxObservation(base,quote,true);
      cachedObservation({...fxOutputReceipt(retained,{retained:!!retained.recovered}),delivery:'cache'});
      return retained;
    }

    const pending = this.inflightFx.get(pairKey);
    if (pending && !pending.signal.aborted) return pending.promise;

    const controller = new AbortController();
    const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const flight = { signal: requestSignal, promise: null };
    this.pendingRequests.add(controller);

    this.state.ratesByPair[pairKey] = {
      // Do not expose or retain an unqualified value while refreshing.
      ...qualifiedExisting,
      ...(retained ? { value: retained } : {}),
      status: 'loading',
      error: null
    };

    const finishObservation=beginFxObservation(base,quote);
    flight.promise = (async () => {
      try {
        const fetched = await fetchLatestReference(base, quote, requestSignal, retained);
        requestSignal.throwIfAborted();
        const result = isEcb
          ? newerVerifiedEcb(newerVerifiedEcb(fetched, retained), this.readStorageCache(storageKey))
          : fetched;
        if (!isEcb) recordMarketSourceReceipt(result.receipt);
        requestSignal.throwIfAborted();
        this.state.ratesByPair[pairKey] = { status: 'ready', value: result, error: null };
        this.state.revision += 1;
        if (result.deliverySource !== ALL_RATES_TODAY_FX_SOURCE_ID) {
          this.writeStorageCache(storageKey, result.payload, result.checkedAt,result.receipt);
        }
        this.updateSnapshot();
        finishObservation(fxOutputReceipt(result));
        return result;
      } catch (err) {
        if (this.inflightFx.get(pairKey) === flight && !controller.signal.aborted) {
          const existing = isEcb ? newerVerifiedEcb(retained, this.readStorageCache(storageKey)) : retained;
          if (signal?.aborted || err?.name === 'AbortError') {
            this.state.ratesByPair[pairKey] = existing ? { status: 'ready', value: existing } : { status: 'idle' };
          } else if (existing && hasAuthorizedReferenceProvider(storageKey, existing)) {
            this.state.ratesByPair[pairKey] = {
              status: 'ready',
              value: {
                ...existing,
                ...evaluateFxRateObservation(existing),
                ...(isEcb ? { recovered: true } : {}),
                stale: true,
                warning: `Rate refresh failed (${err.message}). Retained dated reference only.`
              },
              error: err.message || 'Rate acquisition failed'
            };
          } else {
            this.state.ratesByPair[pairKey] = {
              status: 'error',
              error: err.message || 'Rate acquisition failed'
            };
          }
          this.state.revision += 1;
          this.updateSnapshot();
          const retainedOutput=this.state.ratesByPair[pairKey]?.value;
          if(signal?.aborted||err?.name==='AbortError')finishObservation({outcome:'cancelled',reasonCodes:['APP-11']});
          else if(retainedOutput)finishObservation({...fxOutputReceipt(retainedOutput,{retained:true}),outcome:'partial'});
          else finishObservation({outcome:'failed',usable:false,reasonCodes:['DATA-01']});
        }else finishObservation({outcome:'superseded',reasonCodes:['APP-10']});
        throw err;
      } finally {
        this.pendingRequests.delete(controller);
        if (this.inflightFx.get(pairKey) === flight) this.inflightFx.delete(pairKey);
      }
    })();

    this.inflightFx.set(pairKey, flight);
    this.updateSnapshot();
    return flight.promise;
  }

  // Fetch FX History on-demand
  async fetchRateHistory(base = 'OMR', quote = 'INR', days = 30, { signal } = {}) {
    signal?.throwIfAborted();
    base = base.toUpperCase();
    quote = quote.toUpperCase();
    const pairKey = base + '/' + quote;

    const cached = this.state.historyByPair[pairKey]?.[days];
    const ecbInr = quote === 'INR' && ECB_INR_REFERENCE_BASES.includes(base);
    const cachedFixing = ecbInr ? evaluateEcbFxObservation(cached?.at(-1)?.date) : null;
    if (cached && (!ecbInr || cachedFixing?.missedExpectedFixings === 0)) {
      return cached;
    }

    const flightKey = pairKey + ':' + days;
    const pending = this.inflightHistory.get(flightKey);
    if (pending && !pending.signal.aborted) return pending.promise;

    const controller = new AbortController();
    const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const flight = { signal: requestSignal, promise: null };
    this.pendingRequests.add(controller);
    const historyRequestedAt = Date.now();
    this.state.historyLoading = true;
    this.state.historyError = null;

    flight.promise = Promise.resolve().then(async () => {
      try {
        requestSignal.throwIfAborted();
        const todayIso = new Date(historyRequestedAt).toISOString().slice(0, 10);
        const startIso = subtractCalendarDays(todayIso, days);
        const { series, sourceId, sourceUrl } = await fetchReferenceHistory(
          base, quote, startIso, todayIso, requestSignal, historyRequestedAt
        );
        requestSignal.throwIfAborted();
        recordMarketSourceObservation({
          sourceId, providerAsOf: series.at(-1)?.date, requestedAt: historyRequestedAt, sourceUrl, state: 'HISTORICAL'
        });
        requestSignal.throwIfAborted();

        this.state.historyByPair[pairKey] = {
          ...this.state.historyByPair[pairKey], [days]: series
        };
        this.state.historySourcesByPair[pairKey] = {
          ...this.state.historySourcesByPair[pairKey], [days]: sourceId
        };
        this.state.revision += 1;
        return series;
      } catch (err) {
        if (!requestSignal.aborted && err?.name !== 'AbortError') {
          this.state.historyError = err.message || 'Failed to load historical rate series';
        }
        throw err;
      } finally {
        this.pendingRequests.delete(controller);
        if (this.inflightHistory.get(flightKey) === flight) this.inflightHistory.delete(flightKey);
        if (!controller.signal.aborted) {
          this.state.historyLoading = this.inflightHistory.size > 0;
          this.updateSnapshot();
        }
      }
    });
    this.inflightHistory.set(flightKey, flight);
    this.updateSnapshot();
    return flight.promise;
  }
}

export const macroStore = new MacroStore();

export function useMacroStore() {
  const state = useSyncExternalStore(
    macroStore.subscribe,
    macroStore.getSnapshot,
    macroStore.getServerSnapshot
  );

  return {
    state,
    actions: macroStore
  };
}
