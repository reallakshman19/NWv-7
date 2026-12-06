/**
 * Shared 3-fallback execution and cadence taxonomy for NewsnWeather Market Desk.
 * Clearly distinguishes Live, End-of-Day (EOD), Last Traded (retained/cached),
 * and Unavailable states without inventing dates or values.
 */
import { recordMarketSourceFailure } from '../features/health/marketSourceRecorder.js';

export const CADENCE_TYPES = Object.freeze({
  LIVE: 'LIVE',
  EOD: 'EOD',
  LAST_TRADED: 'LAST_TRADED',
  HOSTED: 'HOSTED',
  CLOSED: 'CLOSED',
  UNAVAILABLE: 'UNAVAILABLE',
});

export const CADENCE_META = Object.freeze({
  [CADENCE_TYPES.LIVE]: Object.freeze({
    id: CADENCE_TYPES.LIVE,
    label: 'Live',
    shortLabel: 'LIVE',
    description: 'Real-time or active session market feed',
  }),
  [CADENCE_TYPES.EOD]: Object.freeze({
    id: CADENCE_TYPES.EOD,
    label: 'End of Day',
    shortLabel: 'EOD',
    description: 'Official closing price, daily NAV, or central-bank reference',
  }),
  [CADENCE_TYPES.LAST_TRADED]: Object.freeze({
    id: CADENCE_TYPES.LAST_TRADED,
    label: 'Last Traded',
    shortLabel: 'LAST TRADED',
    description: 'Most recent verified observation retained from prior session',
  }),
  [CADENCE_TYPES.HOSTED]: Object.freeze({
    id: CADENCE_TYPES.HOSTED,
    label: 'Hosted · Opt-in',
    shortLabel: 'CONNECT',
    description: 'Hosted provider feed — enable Live Feeds to view inline numbers',
  }),
  [CADENCE_TYPES.CLOSED]: Object.freeze({
    id: CADENCE_TYPES.CLOSED,
    label: 'Market Closed',
    shortLabel: 'CLOSED',
    description: 'Exchange session is currently closed or after hours',
  }),
  [CADENCE_TYPES.UNAVAILABLE]: Object.freeze({
    id: CADENCE_TYPES.UNAVAILABLE,
    label: 'Unavailable',
    shortLabel: 'OFFLINE',
    description: 'No live, EOD, or retained observation available',
  }),
});

/**
 * Resolves an honest runtime cadence for exchange-dependent hosted sources.
 * Never claims LIVE when opted out, when the frame failed, or outside market hours.
 */
export function resolveExchangeCadence({
  liveFeedsEnabled = false,
  sessionState = null,
  frameFailed = false,
  supportsIntraday = true,
  fallbackCadence = CADENCE_TYPES.EOD,
} = {}) {
  if (frameFailed) return CADENCE_TYPES.UNAVAILABLE;
  if (!liveFeedsEnabled) return CADENCE_TYPES.HOSTED;
  if (sessionState && sessionState.isOpen === false) return CADENCE_TYPES.CLOSED;
  if (!supportsIntraday) return fallbackCadence;
  return CADENCE_TYPES.LIVE;
}

/**
 * Executes an ordered array of acquisition steps (primary + up to 3 fallbacks),
 * picking the first valid result (or freshest when `pickBest` is provided).
 * Falls back cleanly to a retained `LAST_TRADED` payload if all network tiers fail.
 *
 * @template T
 * @param {Array<{ id: string, label: string, cadence: string, run: () => Promise<T> }>} steps
 * @param {{ signal?: AbortSignal, pickBest?: (current: any, candidate: any) => boolean, retained?: () => { data: T, observedAt?: string } | null, recordFailures?: boolean }} options
 */
export async function runFallbackChain(steps, {
  signal,
  pickBest = null,
  retained = null,
  recordFailures = true,
} = {}) {
  const attempts = [];
  let chosen = null;
  let lastError = null;

  for (let index = 0; index < steps.length; index++) {
    const step = steps[index];
    signal?.throwIfAborted?.();
    const startedAt = Date.now();
    try {
      const data = await step.run(startedAt);
      signal?.throwIfAborted?.();
      attempts.push({
        tier: index + 1,
        sourceId: step.id,
        label: step.label,
        cadence: step.cadence,
        status: 'OK',
      });
      const candidate = {
        ok: true,
        data,
        tier: index + 1,
        totalTiers: steps.length,
        sourceId: step.id,
        sourceLabel: step.label,
        cadence: step.cadence,
      };
      if (!pickBest) {
        return { ...candidate, attempts };
      }
      if (!chosen || pickBest(chosen.data, candidate.data)) {
        chosen = candidate;
      }
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      lastError = error;
      attempts.push({
        tier: index + 1,
        sourceId: step.id,
        label: step.label,
        cadence: step.cadence,
        status: 'FAILED',
        error: error?.message || 'Source request failed',
      });
      if (recordFailures && step.id) {
        recordMarketSourceFailure(step.id, error, startedAt);
      }
    }
  }

  if (chosen) {
    return { ...chosen, attempts };
  }

  if (typeof retained === 'function') {
    const fallback = retained();
    if (fallback && fallback.data != null) {
      return {
        ok: true,
        data: fallback.data,
        tier: steps.length + 1,
        totalTiers: steps.length,
        sourceId: fallback.sourceId || 'personal-local',
        sourceLabel: fallback.sourceLabel || 'Retained local cache',
        cadence: CADENCE_TYPES.LAST_TRADED,
        retained: true,
        error: lastError,
        attempts,
      };
    }
  }

  throw lastError ?? new Error('All market fallback sources failed');
}
