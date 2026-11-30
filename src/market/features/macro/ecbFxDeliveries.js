import { boundedMarketJson } from '../../../services/marketJsonRequest.js';
import { createSourceReceipt } from '../../contracts/sourceReceipt.js';
import {
  ALL_RATES_TODAY_FX_SOURCE_ID, allRatesTodayInrUrl, ecbInrReferenceLegs, getMarketSource
} from '../../registry/sourceRegistry.js';
import { acquireQualifiedReference, projectReferenceObservation } from '../../services/referenceAcquisition.js';
import { evaluateEcbFxObservation } from './fxFreshness.js';

const ECB_PROVENANCE = 'European Central Bank reference rates, served by AllRatesToday';

/** Latest keyless ECB data through the attributed AllRatesToday delivery. */
export async function fetchAllRatesTodayInr(base, { signal, now, fetchImpl = fetch }) {
  const sourceId = ALL_RATES_TODAY_FX_SOURCE_ID;
  const source = getMarketSource(sourceId);
  const pair = base + '/INR';
  const url = allRatesTodayInrUrl(base);
  const request = {
    sourceId, action: 'BROWSER_FETCH', kind: 'FX_REFERENCE', url,
    instrument: { instrumentId: 'FX:' + pair, type: 'FX', currency: 'INR', displayName: pair }
  };
  return acquireQualifiedReference(request, async deadline => {
    const body = await boundedMarketJson(url, {
      signal: deadline, maxBytes: 4_096,
      fetchImpl: (endpoint, options) => fetchImpl(endpoint, {
        ...options, credentials: 'omit', redirect: 'error'
      })
    });
    const { date, rates } = body ?? {};
    const legs = ecbInrReferenceLegs(base);
    const classification = evaluateEcbFxObservation(date, Date.now());
    if (body?.base !== 'EUR' || body.amount !== 1 || body.source !== ECB_PROVENANCE ||
        !classification || !rates || Object.keys(rates).length !== legs.length ||
        !legs.every(leg => Object.hasOwn(rates, leg) && Number.isFinite(rates[leg]) && rates[leg] > 0)) {
      throw new Error('Invalid AllRatesToday ECB reference for ' + pair);
    }
    const rate = rates.INR / (base === 'EUR' ? 1 : rates[base]);
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('Invalid AllRatesToday cross-rate');
    const checkedAt = Date.now();
    const { receiptState, ...freshness } = classification;
    const { receipt, errors } = createSourceReceipt({
      sourceId, publisher: source.publisher, accessMode: source.accessMode, rights: source.rights,
      state: receiptState, validity: 'VALID', providerClockGranularity: 'day',
      providerAsOf: date, requestedAt: new Date(now).toISOString(), checkedAt: new Date(checkedAt).toISOString(),
      originalUrl: url, transportStatus: 200, dataVersion: 'ecb-compat-json'
    });
    if (!receipt) throw new Error('AllRatesToday receipt rejected: ' + errors.join(', '));
    const payload = { base, quote: 'INR', date, rate, referenceProvider: 'ecb', deliverySource: sourceId };
    return { ...payload, ...freshness, receipt, checkedAt, payload };
  }, { signal, project: result => projectReferenceObservation(request, result, result.rate) });
}
