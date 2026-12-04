/**
 * Open-source fawazahmed0/currency-api client (Cloudflare Pages & jsDelivr CDN).
 * Used as CORS-enabled fallback delivery for OMR/INR and non-ECB currency pairs.
 */
import { boundedMarketJson } from '../../../services/marketJsonRequest.js';
import { createSourceReceipt } from '../../contracts/sourceReceipt.js';
import {
  CURRENCY_API_JSDELIVR_SOURCE_ID,
  CURRENCY_API_PAGES_SOURCE_ID,
  currencyApiUrl,
  getMarketSource,
} from '../../registry/sourceRegistry.js';
import { acquireQualifiedReference, projectReferenceObservation } from '../../services/referenceAcquisition.js';
import { evaluateFxRateObservation } from './fxFreshness.js';

const MAX_CURRENCY_JSON_BYTES = 256 * 1024;

export async function fetchCurrencyApiRate(
  base,
  quote,
  {
    sourceId = CURRENCY_API_PAGES_SOURCE_ID,
    signal,
    fetchImpl = fetch,
    now = Date.now(),
  } = {}
) {
  const b = String(base || '').trim().toUpperCase();
  const q = String(quote || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(b) || !/^[A-Z]{3}$/.test(q) || b === q) {
    throw new Error('Invalid currency pair');
  }
  const source = getMarketSource(sourceId);
  if (!source) throw new Error('Unknown Currency API source: ' + sourceId);

  const url = currencyApiUrl(sourceId, b, 'latest');
  const request = {
    sourceId,
    action: 'BROWSER_FETCH',
    kind: 'FX_REFERENCE',
    instrument: { instrumentId: `FX:${b}/${q}`, type: 'FX', currency: q, displayName: `${b}/${q}` },
    url,
  };

  return acquireQualifiedReference(
    request,
    async (deadline) => {
      const body = await boundedMarketJson(url, {
        signal: deadline,
        maxBytes: MAX_CURRENCY_JSON_BYTES,
        fetchImpl: (endpoint, options) => fetchImpl(endpoint, { ...options, credentials: 'omit', redirect: 'error' }),
      });

      const date = body?.date;
      const baseMap = body?.[b.toLowerCase()];
      const rate = Number(baseMap?.[q.toLowerCase()]);
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error(`Invalid rate returned by ${source.publisher} for ${b}/${q}`);
      }

      const classification = evaluateFxRateObservation({ date, referenceProvider: null }, now);
      if (!classification) {
        throw new Error(`Invalid or malformed provider observation date: ${date}`);
      }
      const { receiptState, ...freshness } = classification;
      const checkedAtIso = new Date().toISOString();
      const receiptResult = createSourceReceipt({
        sourceId,
        publisher: source.publisher,
        accessMode: source.accessMode,
        rights: source.rights,
        state: receiptState,
        validity: 'VALID',
        providerClockGranularity: 'day',
        providerAsOf: date,
        requestedAt: new Date(now).toISOString(),
        checkedAt: checkedAtIso,
        originalUrl: url,
        transportStatus: 200,
        dataVersion: 'currency-api-v1',
      });
      if (!receiptResult.ok) {
        throw new Error('Currency API receipt rejected: ' + receiptResult.errors.join(', '));
      }

      const payload = { date, base: b, quote: q, rate, deliverySource: sourceId };
      return {
        ...payload,
        referenceProvider: null,
        ...freshness,
        receipt: receiptResult.receipt,
        checkedAt: now,
        payload,
      };
    },
    {
      signal,
      project: (result) => projectReferenceObservation(request, result, result.rate),
    }
  );
}
