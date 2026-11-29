/**
 * NWv7 Market Desk R2.1 - WP-06 Unified Currency and Macro Store
 * Manages dated currency references and their browser-local cache.
 * Only USD/INR can fall back to the exact ECB cross from a second delivery path.
 */

import { useSyncExternalStore } from 'react';
import { FRANKFURTER_SOURCE_ID, frankfurterHistoryUrl, fxClient } from './fxClient.js';
import {
  ECB_FX_SOURCE_ID, ecbUsdInrHistoryUrl, fetchEcbUsdInr, fetchEcbUsdInrHistory
} from './ecbFxReference.js';
import { subtractCalendarDays } from './fxMath.js';
import { evaluateFxObservation } from './fxFreshness.js';
import { recordMarketSourceReceipt, recordMarketSourceFailure, recordMarketSourceObservation } from '../health/marketSourceRecorder.js';

export const OMR_INR_STORAGE_KEY = 'nw7.omr-inr.frankfurter.v1';
export const USD_INR_STORAGE_KEY = 'nw7.usd-inr.frankfurter.v1';

const RETAINED_RATE_MS = 7 * 86400000;

/** Keeps the ECB reference basis and the provider that delivered it visible. */
export function formatFxReferenceSource(rate) {
  if (rate.deliverySource === ECB_FX_SOURCE_ID) return 'ECB-derived cross · ECB Data API';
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

/** Keeps the original date and basis when changing the USD/INR delivery path. */
async function fetchLatestReference(base, quote, signal, earliestDate) {
  const storageKey = getStorageKeyForPair(base, quote);
  const startedAt = Date.now();
  let primary;
  let primaryError;
  try {
    const result = await fxClient.fetchLatestRate(base, quote, { signal });
    if (!hasAuthorizedReferenceProvider(storageKey, result) ||
        !hasAuthorizedReferenceProvider(storageKey, result.payload)) {
      throw new Error('USD/INR requires an ECB-derived reference');
    }
    if (earliestDate && result.date < earliestDate) throw new Error('The provider returned an older observation');
    primary = result;
  } catch (error) {
    recordMarketSourceFailure(FRANKFURTER_SOURCE_ID, error, startedAt);
    if (storageKey !== USD_INR_STORAGE_KEY || signal?.aborted || error?.name === 'AbortError') throw error;
    primaryError = error;
  }

  if (storageKey !== USD_INR_STORAGE_KEY || (primary && primary.freshness !== 'EXPIRED')) return primary;

  const fallbackStarted = Date.now();
  try {
    const backup = await fetchEcbUsdInr({ signal, fetchImpl: fetch, now: fallbackStarted });
    if (earliestDate && backup.date < earliestDate) throw new Error('The ECB returned an older observation');
    if (primary && backup.date <= primary.date) return primary;
    return backup;
  } catch (error) {
    recordMarketSourceFailure(ECB_FX_SOURCE_ID, error, fallbackStarted);
    if (signal?.aborted || error?.name === 'AbortError') throw error;
    if (!primary) throw primaryError ?? error;
    return primary;
  }
}

/** Loads a daily series from the ECB or its Frankfurter distribution path. */
async function fetchReferenceHistory(base, quote, startDate, endDate, signal, requestedAt) {
  if (getStorageKeyForPair(base, quote) === USD_INR_STORAGE_KEY) {
    try {
      const series = await fetchEcbUsdInrHistory(startDate, endDate, { signal, fetchImpl: fetch, now: requestedAt });
      return { series, sourceId: ECB_FX_SOURCE_ID, sourceUrl: ecbUsdInrHistoryUrl(startDate, endDate) };
    } catch (error) {
      recordMarketSourceFailure(ECB_FX_SOURCE_ID, error, requestedAt);
      if (signal?.aborted || error?.name === 'AbortError') throw error;
    }
  }

  try {
    const series = await fxClient.fetchRateHistory(startDate, endDate, base, quote, { signal });
    return { series, sourceId: FRANKFURTER_SOURCE_ID, sourceUrl: frankfurterHistoryUrl(startDate, endDate, base, quote) };
  } catch (error) {
    recordMarketSourceFailure(FRANKFURTER_SOURCE_ID, error, requestedAt);
    throw error;
  }
}

class MacroStore {
  constructor() {
    this.listeners = new Set();
    this.state = null;
    this.cachedSnapshot = null;
    this.inflightFx = new Map();
    this.requestId = 0;
    this.latestRequestByPair = new Map();

    this.init();
  }

  init() {
    this.inflightFx.clear();
    this.requestId = 0;
    this.latestRequestByPair.clear();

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
      const classification = evaluateFxObservation(payload.date, now);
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
          ...(key === USD_INR_STORAGE_KEY && payload.deliverySource === ECB_FX_SOURCE_ID
            ? { deliverySource: ECB_FX_SOURCE_ID } : {}),
          ...classification,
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
    const pairKey = `${base.toUpperCase()}/${quote.toUpperCase()}`;
    const storageKey = getStorageKeyForPair(base, quote);

    // Recheck provenance as well as age before using an in-memory observation.
    const existingReady = this.state.ratesByPair[pairKey];
    const qualifiedExisting = hasAuthorizedReferenceProvider(storageKey, existingReady?.value)
      ? existingReady : undefined;
    const freshness = evaluateFxObservation(qualifiedExisting?.value?.date);
    if (!force && qualifiedExisting?.status === 'ready' &&
        freshness && freshness.freshness !== 'EXPIRED') {
      return qualifiedExisting.value;
    }

    if (this.inflightFx.has(pairKey)) {
      return this.inflightFx.get(pairKey);
    }

    const currentReqId = ++this.requestId;
    this.latestRequestByPair.set(pairKey, currentReqId);

    this.state.ratesByPair[pairKey] = {
      // Do not expose or retain an unqualified value while refreshing.
      ...qualifiedExisting,
      status: 'loading',
      error: null
    };
    this.updateSnapshot();

    const fetchPromise = (async () => {
      try {
        const result = await fetchLatestReference(base, quote, signal, qualifiedExisting?.value?.date);
        recordMarketSourceReceipt(result.receipt);

        // Race protection
        if (currentReqId === this.latestRequestByPair.get(pairKey)) {
          this.state.ratesByPair[pairKey] = {
            status: 'ready',
            value: result,
            error: null
          };
          this.state.revision += 1;
          this.writeStorageCache(storageKey, result.payload, result.checkedAt);
          this.updateSnapshot();
        }
        return result;
      } catch (err) {
        if (currentReqId === this.latestRequestByPair.get(pairKey)) {
          // If we have an existing cached rate, retain it with a warning
          const existing = this.state.ratesByPair[pairKey]?.value;
          if (existing && hasAuthorizedReferenceProvider(storageKey, existing)) {
            this.state.ratesByPair[pairKey] = {
              status: 'ready',
              value: {
                ...existing,
                ...evaluateFxObservation(existing.date),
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
        this.inflightFx.delete(pairKey);
      }
    })();

    this.inflightFx.set(pairKey, fetchPromise);
    return fetchPromise;
  }

  // Fetch FX History on-demand
  async fetchRateHistory(base = 'OMR', quote = 'INR', days = 30, { signal } = {}) {
    const pairKey = `${base.toUpperCase()}/${quote.toUpperCase()}`;

    // Check in-memory history cache
    if (this.state.historyByPair[pairKey]?.[days]) {
      return this.state.historyByPair[pairKey][days];
    }

    const historyRequestedAt = Date.now();
    this.state.historyLoading = true;
    this.state.historyError = null;
    this.updateSnapshot();

    try {
      const todayIso = new Date(historyRequestedAt).toISOString().slice(0, 10);
      const startIso = subtractCalendarDays(todayIso, days);

      const { series, sourceId, sourceUrl } = await fetchReferenceHistory(base, quote, startIso, todayIso, signal, historyRequestedAt);
      recordMarketSourceObservation({
        sourceId,
        providerAsOf: series.at(-1)?.date,
        requestedAt: historyRequestedAt,
        sourceUrl,
        state: 'HISTORICAL'
      });

      const currentPairHist = this.state.historyByPair[pairKey] || {};
      this.state.historyByPair[pairKey] = {
        ...currentPairHist,
        [days]: series
      };
      this.state.historySourcesByPair[pairKey] = {
        ...this.state.historySourcesByPair[pairKey],
        [days]: sourceId
      };
      this.state.historyLoading = false;
      this.state.revision += 1;
      this.updateSnapshot();

      return series;
    } catch (err) {
      this.state.historyLoading = false;
      this.state.historyError = err.message || 'Failed to load historical rate series';
      this.updateSnapshot();
      throw err;
    }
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
