/**
 * NWv7 Market Desk R2.1 - WP-06 Unified Currency and Macro Store
 * Manages dated currency references and their browser-local cache.
 * USD/INR can fall back to the same daily ECB reference through other delivery paths.
 */

import { useSyncExternalStore } from 'react';
import { FRANKFURTER_SOURCE_ID, frankfurterHistoryUrl, fxClient } from './fxClient.js';
import {
  ECB_FX_SOURCE_ID, ecbUsdInrHistoryUrl, fetchEcbUsdInr, fetchEcbUsdInrHistory
} from './ecbFxReference.js';
import {
  ALL_RATES_TODAY_FX_SOURCE_ID, ECB_ARCHIVE_SOURCE_ID, archiveCoversEcbHorizon,
  fetchAllRatesTodayUsdInr, fetchAllRatesTodayUsdInrHistory, fetchEcbUsdInrArchive
} from './ecbFxDeliveries.js';
import { ecbUsdInrArchiveUrl } from '../../registry/sourceRegistry.js';
import { subtractCalendarDays } from './fxMath.js';
import { evaluateEcbFxObservation, evaluateFxRateObservation } from './fxFreshness.js';
import { recordMarketSourceReceipt, recordMarketSourceFailure, recordMarketSourceObservation } from '../health/marketSourceRecorder.js';

export const OMR_INR_STORAGE_KEY = 'nw7.omr-inr.frankfurter.v1';
export const USD_INR_STORAGE_KEY = 'nw7.usd-inr.frankfurter.v1';

const RETAINED_RATE_MS = 7 * 86400000;

/** Keeps the ECB reference basis and the provider that delivered it visible. */
export function formatFxReferenceSource(rate) {
  if (rate.deliverySource === ECB_FX_SOURCE_ID) return 'ECB-derived cross · ECB Data API';
  if (rate.deliverySource === ALL_RATES_TODAY_FX_SOURCE_ID) return 'ECB-derived cross via AllRatesToday';
  if (rate.deliverySource === ECB_ARCHIVE_SOURCE_ID) return 'ECB-derived cross · NWv7 archive';
  return rate.referenceProvider === 'ecb' ? 'ECB-derived cross via Frankfurter' : 'Frankfurter blended reference';
}

// Only the ECB-derived USD/INR route is authorized for automatic display.
// Legacy blended/unknown provenance is not a usable observation for that pair.
function hasAuthorizedReferenceProvider(key, observation) {
  return key !== USD_INR_STORAGE_KEY || observation?.referenceProvider === 'ecb';
}

function getStorageKeyForPair(base, quote) {
  const b = String(base).toUpperCase();
  const q = String(quote).toUpperCase();
  if (b === 'OMR' && q === 'INR') return OMR_INR_STORAGE_KEY;
  if (b === 'USD' && q === 'INR') return USD_INR_STORAGE_KEY;
  return `nw7.fx-${b.toLowerCase()}-${q.toLowerCase()}.frankfurter.v1`;
}

function reportReferenceFailure(sourceId, error, startedAt, signal) {
  signal?.throwIfAborted();
  if (error?.name === 'AbortError') throw error;
  recordMarketSourceFailure(sourceId, error, startedAt);
}

function qualifyLatestEcb(result, retained, now) {
  if (result?.referenceProvider !== 'ecb' || result.payload?.referenceProvider !== 'ecb') {
    throw new Error('USD/INR requires an ECB-derived reference');
  }
  const classification = evaluateEcbFxObservation(result.date, now);
  if (!classification || result.base !== 'USD' || result.quote !== 'INR' || !Number.isFinite(result.rate) ||
      result.rate <= 0 || result.payload.date !== result.date || result.payload.rate !== result.rate ||
      result.payload.base !== 'USD' || result.payload.quote !== 'INR' ||
      !Number.isSafeInteger(result.checkedAt) || result.checkedAt <= 0 || result.checkedAt > now) {
    throw new Error('Invalid USD/INR reference observation');
  }
  if (retained?.date > result.date) throw new Error('The provider returned an older observation');
  return { ...result, ...classification };
}

function recoverVerifiedEcb(result, prior) {
  const retained = prior?.date === result.date ? prior : result;
  return { ...retained, ...evaluateEcbFxObservation(retained.date), recovered: true, stale: true };
}

function newerVerifiedEcb(result, other) {
  if (other && (!result || other.date > result.date || (other.date === result.date && other.checkedAt > result.checkedAt))) {
    return other;
  }
  return result;
}

/** Retain the newest verified fixing while advancing past a missed publication. */
async function fetchLatestReference(base, quote, signal, retained) {
  if (getStorageKeyForPair(base, quote) !== USD_INR_STORAGE_KEY) {
    const startedAt = Date.now();
    try {
      const result = await fxClient.fetchLatestRate(base, quote, { signal });
      if (retained?.date > result.date) throw new Error('The provider returned an older observation');
      return result;
    } catch (error) {
      reportReferenceFailure(FRANKFURTER_SOURCE_ID, error, startedAt, signal);
      throw error;
    }
  }

  const deliveries = [
    [FRANKFURTER_SOURCE_ID, now => fxClient.fetchLatestRate(base, quote, { signal, now })],
    [ECB_FX_SOURCE_ID, now => fetchEcbUsdInr({ signal, fetchImpl: fetch, now })],
    [ALL_RATES_TODAY_FX_SOURCE_ID, now => fetchAllRatesTodayUsdInr({ signal, now })]
  ];
  let best;
  let firstError;
  for (const [sourceId, attempt] of deliveries) {
    const startedAt = Date.now();
    try {
      signal?.throwIfAborted();
      const result = qualifyLatestEcb(await attempt(startedAt), retained, Date.now());
      signal?.throwIfAborted();
      if (result.receipt) {
        recordMarketSourceReceipt(result.missedExpectedFixings === 0
          ? result.receipt
          : { ...result.receipt, reasonCode: 'ECB_FIXING_MISSED' });
      }
      if (result.missedExpectedFixings === 0) {
        return sourceId !== FRANKFURTER_SOURCE_ID && retained?.date === result.date
          ? recoverVerifiedEcb(result, retained)
          : result;
      }
      if (!best || result.date > best.date) best = result;
    } catch (error) {
      reportReferenceFailure(sourceId, error, startedAt, signal);
      firstError ??= error;
    }
  }

  const startedAt = Date.now();
  try {
    signal?.throwIfAborted();
    const archived = await fetchEcbUsdInrArchive(7, { signal, now: startedAt });
    signal?.throwIfAborted();
    if (archived) {
      const result = qualifyLatestEcb(archived.result, retained, Date.now());
      recordMarketSourceReceipt(result.receipt);
      if (!best || result.date > best.date) return recoverVerifiedEcb(result, retained);
    }
  } catch (error) {
    reportReferenceFailure(ECB_ARCHIVE_SOURCE_ID, error, startedAt, signal);
    firstError ??= error;
  }
  if (best) return recoverVerifiedEcb(best, retained);
  throw firstError ?? new Error('USD/INR reference unavailable');
}

/** Prefer retained coverage for the selected horizon before querying live history. */
async function fetchReferenceHistory(base, quote, days, startDate, endDate, signal, requestedAt) {
  const isEcb = getStorageKeyForPair(base, quote) === USD_INR_STORAGE_KEY;
  const fetchFrankfurterHistory = async () => ({
    series: await fxClient.fetchRateHistory(startDate, endDate, base, quote, { signal }),
    sourceUrl: frankfurterHistoryUrl(startDate, endDate, base, quote)
  });
  if (!isEcb) {
    try {
      return { ...await fetchFrankfurterHistory(), sourceId: FRANKFURTER_SOURCE_ID };
    } catch (error) {
      reportReferenceFailure(FRANKFURTER_SOURCE_ID, error, requestedAt, signal);
      throw error;
    }
  }

  try {
    const archived = await fetchEcbUsdInrArchive(days, { signal, now: requestedAt });
    signal?.throwIfAborted();
    if (archived && archiveCoversEcbHorizon(archived.observations, startDate, Date.now())) {
      return { series: archived.observations, sourceId: ECB_ARCHIVE_SOURCE_ID, receipt: archived.result.receipt };
    }
  } catch (error) {
    reportReferenceFailure(ECB_ARCHIVE_SOURCE_ID, error, requestedAt, signal);
  }

  const deliveries = [
    [ECB_FX_SOURCE_ID, async () => ({
      series: await fetchEcbUsdInrHistory(startDate, endDate, { signal, fetchImpl: fetch, now: requestedAt }),
      sourceUrl: ecbUsdInrHistoryUrl(startDate, endDate)
    })],
    [FRANKFURTER_SOURCE_ID, fetchFrankfurterHistory],
    [ALL_RATES_TODAY_FX_SOURCE_ID, () => fetchAllRatesTodayUsdInrHistory(startDate, endDate, { signal, now: requestedAt })]
  ];
  let best;
  let lastError;
  for (const [sourceId, attempt] of deliveries) {
    try {
      signal?.throwIfAborted();
      const history = { ...await attempt(), sourceId };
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
      window.addEventListener('nw7:cache-cleared', this.handleCacheCleared);
      window.addEventListener('storage', this.handleStorageEvent);
    }
  }

  init() {
    this.cancelFxRequests();

    const cachedOmr = this.readStorageCache(OMR_INR_STORAGE_KEY);
    const cachedUsd = this.readStorageCache(USD_INR_STORAGE_KEY);

    const initialRates = {};
    if (cachedOmr) initialRates['OMR/INR'] = { status: 'ready', value: cachedOmr };
    if (cachedUsd) initialRates['USD/INR'] = { status: 'ready', value: cachedUsd };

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
    if (event.newValue === null && [null, OMR_INR_STORAGE_KEY, USD_INR_STORAGE_KEY].includes(event.key)) {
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
      const now = Date.now();
      // The cache TTL applies to retrieval, not the provider observation date.
      // Re-evaluate the observation every time a cached rate is read.
      const rate = Number(payload.rate);
      const deliverySource = payload.deliverySource;
      const isArchive = key === USD_INR_STORAGE_KEY && deliverySource === ECB_ARCHIVE_SOURCE_ID;
      if (deliverySource === ALL_RATES_TODAY_FX_SOURCE_ID || (isArchive && !ecbUsdInrArchiveUrl(7))) return null;
      const classification = evaluateFxRateObservation(payload, now);
      if (checkedAt >= 0 && checkedAt <= now &&
          now - checkedAt < RETAINED_RATE_MS &&
          Number.isFinite(rate) && rate > 0 &&
          getStorageKeyForPair(payload.base, payload.quote) === key &&
          hasAuthorizedReferenceProvider(key, payload) &&
          classification) {
        return {
          base: payload.base,
          quote: payload.quote,
          rate,
          date: payload.date,
          referenceProvider: payload.referenceProvider === 'ecb' && key === USD_INR_STORAGE_KEY ? 'ecb' : null,
          ...(key === USD_INR_STORAGE_KEY && [ECB_FX_SOURCE_ID, ECB_ARCHIVE_SOURCE_ID].includes(deliverySource)
            ? { deliverySource } : {}),
          ...classification,
          ...(isArchive ? { recovered: true, stale: true } : {}),
          checkedAt,
          payload
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  writeStorageCache(key, payload, checkedAt = Date.now()) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      // Conforms strictly to existing schema: { payload, checkedAt }
      const record = JSON.stringify({ payload, checkedAt });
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
    const pairKey = `${base.toUpperCase()}/${quote.toUpperCase()}`;
    const storageKey = getStorageKeyForPair(base, quote);
    const isEcb = storageKey === USD_INR_STORAGE_KEY;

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
          this.writeStorageCache(storageKey, result.payload, result.checkedAt);
        }
        this.updateSnapshot();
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
        }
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
    const pairKey = `${base.toUpperCase()}/${quote.toUpperCase()}`;

    // Check in-memory history cache
    if (this.state.historyByPair[pairKey]?.[days]) {
      return this.state.historyByPair[pairKey][days];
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
        const { series, sourceId, sourceUrl, receipt } = await fetchReferenceHistory(
          base, quote, days, startIso, todayIso, requestSignal, historyRequestedAt
        );
        requestSignal.throwIfAborted();
        if (receipt) recordMarketSourceReceipt(receipt);
        else recordMarketSourceObservation({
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
