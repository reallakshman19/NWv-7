import { createPriceRefreshCoordinator } from './priceRefreshCoordinator.js';
import { canonicalFundCode } from '../contracts/instrumentIdentity.js';
import {
  ALL_RATES_TODAY_FX_SOURCE_ID, CURRENCY_API_JSDELIVR_SOURCE_ID, CURRENCY_API_PAGES_SOURCE_ID,
  ECB_FX_SOURCE_ID, GOLD_API_SOURCE_ID
} from '../registry/sourceRegistry.js';

async function acquireWithCancellation(acquire, signal) {
  signal.throwIfAborted();
  let onAbort;
  const cancelled = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, {once:true});
  });
  try {
    return await Promise.race([
      Promise.resolve().then(() => { signal.throwIfAborted(); return acquire(signal); }),
      cancelled
    ]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

/** Bridge existing on-demand clients to the vNext contract without replacing
 * their return shapes, store-level coalescing, cache or provider cooldown.
 * A single attempt preserves provider-specific fallback and avoids extra
 * requests after a 429. No data is persisted by this bridge.
 */
export async function acquireQualifiedReference(request, acquire, { signal, project } = {}) {
  const coordinator = createPriceRefreshCoordinator({timeoutMs:8000,maxRetries:0});
  let payload, originalError;
  const result = await coordinator.refresh(request, async ({signal:deadline}) => {
    const combined = signal ? AbortSignal.any([signal,deadline]) : deadline;
    try {
      combined.throwIfAborted();
      payload = await acquireWithCancellation(acquire, combined);
      combined.throwIfAborted();
      return project(payload);
    } catch (error) {
      originalError = error;
      throw error;
    }
  });
  if (result.state !== 'QUALIFIED_NATIVE') {
    if (result.reasonCode === 'TIMEOUT' && !signal?.aborted) {
      throw new DOMException('Market reference request timed out', 'TimeoutError');
    }
    throw originalError ?? new Error('Reference acquisition rejected: ' + result.reasonCode);
  }
  return payload;
}

export function projectReferenceObservation(request, payload, value) {
  const instrumentId = request.instrument.instrumentId;
  const fxSources = [
    'frankfurter', ECB_FX_SOURCE_ID, ALL_RATES_TODAY_FX_SOURCE_ID,
    CURRENCY_API_PAGES_SOURCE_ID, CURRENCY_API_JSDELIVR_SOURCE_ID
  ];
  const identityMatches = request.sourceId === 'mfapi'
    ? instrumentId === 'FUND:' + canonicalFundCode(payload?.schemeCode)
    : request.sourceId === GOLD_API_SOURCE_ID
      ? instrumentId === 'COMMODITY:' + String(payload?.symbol || '').toUpperCase() + '/' + String(payload?.currency || '').toUpperCase()
      : fxSources.includes(request.sourceId) && instrumentId === 'FX:' + payload?.base + '/' + payload?.quote;
  if (!identityMatches) throw new Error('REFERENCE_IDENTITY_MISMATCH');
  const receipt = payload?.receipt;
  const observedAt = request.sourceId === GOLD_API_SOURCE_ID ? payload?.collectedAt : payload?.date;
  const tradingDate = request.sourceId === GOLD_API_SOURCE_ID
    ? (typeof observedAt === 'string' ? observedAt.slice(0, 10) : null)
    : payload?.date;
  const id = JSON.stringify([request.sourceId, request.instrument.instrumentId, observedAt]);
  return {
    observation: {
      instrumentId: request.instrument.instrumentId, sourceId: request.sourceId,
      currency: request.instrument.currency, kind: request.kind, receiptId: id,
      value, observedAt, tradingDate, validity: 'VALID'
    },
    receiptRecord: { id, receipt }
  };
}
