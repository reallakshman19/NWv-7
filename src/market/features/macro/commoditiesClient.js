/**
 * Live precious metals acquisition & shared store (`api.gold-api.com` for XAU & XAG).
 * Computes INR/10g (Gold) and INR/kg (Silver) using verified USD/INR reference rates
 * and retains verified quotes in browser storage for Last Traded fallback.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLiveFeedsPreference } from '../../services/liveFeedsPreference.js';
import { boundedMarketJson } from '../../../services/marketJsonRequest.js';
import { createSourceReceipt, isSourceClock } from '../../contracts/sourceReceipt.js';
import { GOLD_API_SOURCE_ID, goldApiUrl, getMarketSource } from '../../registry/sourceRegistry.js';
import { acquireQualifiedReference, projectReferenceObservation } from '../../services/referenceAcquisition.js';
import { recordMarketSourceReceipt, recordMarketSourceFailure } from '../health/marketSourceRecorder.js';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';

export const COMMODITIES_CACHE_KEY = 'newsapp.market-commodities.v1';
export const TROY_OZ_GRAMS = 31.1034768;
const TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 4_096;
const STALE_MS = 120_000;
const RETAIN_MS = 72 * 60 * 60 * 1000;

export const SUPPORTED_METALS = Object.freeze([
  { symbol: 'XAU', name: 'Gold', indianUnit: '10 g', gramsFactor: 10 },
  { symbol: 'XAG', name: 'Silver', indianUnit: '1 kg', gramsFactor: 1000 },
]);

export function convertUsdPerOzToInr(symbol, usdPerOz, usdInrRate) {
  const metal = SUPPORTED_METALS.find((m) => m.symbol === symbol);
  if (!metal || !Number.isFinite(usdPerOz) || usdPerOz <= 0 || !Number.isFinite(usdInrRate) || usdInrRate <= 0) {
    return null;
  }
  return (usdPerOz * usdInrRate / TROY_OZ_GRAMS) * metal.gramsFactor;
}

function readMetalPayload(payload, expectedSymbol, now) {
  const { symbol, currency, price, updatedAt } = payload ?? {};
  if (
    symbol !== expectedSymbol ||
    currency !== 'USD' ||
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price <= 0 ||
    typeof updatedAt !== 'string' ||
    !isSourceClock(updatedAt, 'instant')
  ) {
    throw new Error(`Gold API returned an invalid ${expectedSymbol}/USD quote`);
  }
  const collectedMs = Date.parse(updatedAt);
  if (collectedMs > now + 60_000) {
    throw new Error(`Gold API collection time is in the future for ${expectedSymbol}`);
  }
  return { symbol: expectedSymbol, currency: 'USD', price, collectedAt: updatedAt, collectedMs };
}

export async function fetchMetalSpotQuote(symbol = 'XAU', { signal, fetchImpl = fetch, now = Date.now() } = {}) {
  const sym = String(symbol || '').trim().toUpperCase();
  const metal = SUPPORTED_METALS.find((m) => m.symbol === sym);
  if (!metal) throw new Error('Unsupported commodity symbol: ' + sym);

  const source = getMarketSource(GOLD_API_SOURCE_ID);
  const url = goldApiUrl(sym);
  const request = {
    sourceId: GOLD_API_SOURCE_ID,
    action: 'BROWSER_FETCH',
    kind: 'SPOT_QUOTE',
    instrument: {
      instrumentId: `COMMODITY:${sym}/USD`,
      type: 'COMMODITY',
      currency: 'USD',
      displayName: `${metal.name} (${sym}/USD)`,
    },
    url,
  };

  return acquireQualifiedReference(
    request,
    async (deadline) => {
      const payload = await boundedMarketJson(url, {
        signal: deadline,
        timeoutMs: TIMEOUT_MS,
        maxBytes: MAX_RESPONSE_BYTES,
        fetchImpl: (endpoint, options) => fetchImpl(endpoint, { ...options, credentials: 'omit', redirect: 'error' }),
      });
      const quote = readMetalPayload(payload, sym, Date.now());
      const receiptResult = createSourceReceipt({
        sourceId: GOLD_API_SOURCE_ID,
        publisher: source.publisher,
        accessMode: source.accessMode,
        rights: source.rights,
        state: 'READY',
        validity: 'VALID',
        providerClockGranularity: 'instant',
        providerAsOf: quote.collectedAt,
        requestedAt: new Date(now).toISOString(),
        checkedAt: new Date().toISOString(),
        originalUrl: url,
        transportStatus: 200,
        dataVersion: 'gold-api-v1',
      });
      if (!receiptResult.ok) {
        throw new Error('Gold API receipt rejected: ' + receiptResult.errors.join(', '));
      }
      return {
        ...quote,
        receipt: receiptResult.receipt,
        checkedAt: now,
      };
    },
    {
      signal,
      project: (quote) => projectReferenceObservation(request, quote, quote.price),
    }
  );
}

class CommoditiesStore {
  constructor() {
    this.listeners = new Set();
    this.inflight = new Map();
    this.cacheGeneration = 0;
    this.init();
  }

  init() {
    const quotes = {};
    const cached = this.readCache();
    const now = Date.now();
    for (const { symbol } of SUPPORTED_METALS) {
      const item = cached[symbol];
      if (item && Number.isFinite(item.collectedMs) && now - item.collectedMs < RETAIN_MS) {
        quotes[symbol] = {
          status: 'ready',
          cadence: now - item.collectedMs < STALE_MS ? CADENCE_TYPES.LIVE : CADENCE_TYPES.LAST_TRADED,
          value: item,
          error: null,
        };
      }
    }
    this.state = { quotes, revision: 1 };
    this.snapshot = Object.freeze({ ...this.state, quotes: { ...quotes } });
    if (typeof window !== 'undefined' && !this._wiredEvents) {
      this._wiredEvents = true;
      window.addEventListener('newsapp:cache-cleared', (event) => {
        if (['commodities', 'all'].includes(event.detail?.target)) {
          this.cacheGeneration += 1;
          this.inflight.clear();
          this.init();
          this.notify();
        }
      });
    }
  }

  readCache() {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    try {
      const raw = window.localStorage.getItem(COMMODITIES_CACHE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  writeCache(symbol, quote) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const current = this.readCache();
      current[symbol] = {
        symbol: quote.symbol,
        currency: quote.currency,
        price: quote.price,
        collectedAt: quote.collectedAt,
        collectedMs: quote.collectedMs,
      };
      window.localStorage.setItem(COMMODITIES_CACHE_KEY, JSON.stringify(current));
    } catch {
      // Storage quota/privacy errors ignored
    }
  }

  notify() {
    this.snapshot = Object.freeze({
      revision: this.state.revision,
      quotes: { ...this.state.quotes },
    });
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore subscriber error
      }
    }
  }

  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;
  getServerSnapshot = () => this.snapshot;

  async fetchMetal(symbol = 'XAU', { force = false, signal, fetchImpl = fetch } = {}) {
    const sym = String(symbol || '').trim().toUpperCase();
    const existing = this.state.quotes[sym];
    const now = Date.now();
    if (!force && existing?.value && now - existing.value.collectedMs < STALE_MS) {
      return existing.value;
    }
    const pending = this.inflight.get(sym);
    if (pending) return pending;

    const generation = this.cacheGeneration;
    this.state.quotes[sym] = {
      status: 'loading',
      cadence: existing?.value ? CADENCE_TYPES.LAST_TRADED : CADENCE_TYPES.UNAVAILABLE,
      value: existing?.value || null,
      error: null,
    };
    this.state.revision += 1;
    this.notify();

    const promise = (async () => {
      const startedAt = Date.now();
      try {
        const quote = await fetchMetalSpotQuote(sym, { signal, fetchImpl, now: startedAt });
        if (generation !== this.cacheGeneration || signal?.aborted) {
          throw Object.assign(new Error(`Stale ${sym} quote discarded after cache clear`), { name: 'AbortError' });
        }
        if (existing?.value && quote.collectedMs < existing.value.collectedMs) {
          throw new Error(`Gold API returned older data for ${sym}`);
        }
        const ageMs = Math.max(0, Date.now() - quote.collectedMs);
        if (ageMs >= RETAIN_MS) {
          throw new Error(`Gold API returned an expired ${sym}/USD quote older than 72 hours`);
        }
        const liveCadence = ageMs < STALE_MS ? CADENCE_TYPES.LIVE : CADENCE_TYPES.LAST_TRADED;
        recordMarketSourceReceipt(quote.receipt);
        this.writeCache(sym, quote);
        this.state.quotes[sym] = {
          status: 'ready',
          cadence: liveCadence,
          value: quote,
          error: null,
        };
        this.state.revision += 1;
        this.notify();
        return quote;
      } catch (err) {
        if (generation !== this.cacheGeneration) throw err;
        if (err?.name === 'AbortError' || signal?.aborted) {
          if (existing) this.state.quotes[sym] = existing;
          else delete this.state.quotes[sym];
          this.state.revision += 1;
          this.notify();
          throw err;
        }
        recordMarketSourceFailure(GOLD_API_SOURCE_ID, err, startedAt);
        const retained = existing?.value && Date.now() - existing.value.collectedMs < RETAIN_MS
          ? existing.value
          : null;
        this.state.quotes[sym] = {
          status: retained ? 'ready' : 'error',
          cadence: retained ? CADENCE_TYPES.LAST_TRADED : CADENCE_TYPES.UNAVAILABLE,
          value: retained,
          error: err?.message || `Failed to load ${sym}/USD`,
        };
        this.state.revision += 1;
        this.notify();
        throw err;
      } finally {
        if (this.inflight.get(sym) === promise) {
          this.inflight.delete(sym);
        }
      }
    })();

    this.inflight.set(sym, promise);
    return promise;
  }

  async fetchAllMetals(options = {}) {
    return Promise.allSettled(
      SUPPORTED_METALS.map(({ symbol }) => this.fetchMetal(symbol, options))
    );
  }
}

export const commoditiesStore = new CommoditiesStore();

export function projectMetalDisplay(entry, now, liveFeedsEnabled = true) {
  if (!entry?.value) return entry;
  const age = now - entry.value.collectedMs;
  if (age >= RETAIN_MS) return { ...entry, value: null, cadence: CADENCE_TYPES.UNAVAILABLE };
  if (entry.cadence === CADENCE_TYPES.LIVE && (!liveFeedsEnabled || age >= STALE_MS)) {
    return { ...entry, cadence: CADENCE_TYPES.LAST_TRADED };
  }
  return entry;
}

export function useCommoditiesStore() {
  const state = useSyncExternalStore(
    commoditiesStore.subscribe,
    commoditiesStore.getSnapshot,
    commoditiesStore.getServerSnapshot
  );
  const { liveFeedsEnabled } = useLiveFeedsPreference();
  const [now, setNow] = useState(Date.now);
  const deadlines = Object.values(state.quotes).flatMap(entry => {
    const collected = entry?.value?.collectedMs;
    return Number.isFinite(collected) ? [collected + STALE_MS, collected + RETAIN_MS] : [];
  }).filter(deadline => deadline > now);
  const next = deadlines.length ? Math.min(...deadlines) : null;
  useEffect(() => {
    if (next === null) return undefined;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1, next - Date.now() + 1));
    return () => clearTimeout(timer);
  }, [next]);
  const quotes = Object.fromEntries(Object.entries(state.quotes).map(([symbol, entry]) =>
    [symbol, projectMetalDisplay(entry, now, liveFeedsEnabled)]));
  return { state: { ...state, quotes }, actions: commoditiesStore };
}
