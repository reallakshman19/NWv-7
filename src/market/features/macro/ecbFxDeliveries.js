import { createSourceReceipt } from '../../contracts/sourceReceipt.js';
import { boundedMarketJson } from '../../../services/marketJsonRequest.js';
import {
  ALL_RATES_TODAY_FX_SOURCE_ID, ECB_ARCHIVE_SOURCE_ID, allRatesTodayUsdInrUrl,
  ecbUsdInrArchiveUrl, getMarketSource
} from '../../registry/sourceRegistry.js';
import { acquireQualifiedReference, projectReferenceObservation } from '../../services/referenceAcquisition.js';
import { evaluateEcbFxObservation, isEcbFixingDay } from './fxFreshness.js';
import { subtractCalendarDays } from './fxMath.js';

export {
  ALL_RATES_TODAY_FX_SOURCE_ID, ALL_RATES_TODAY_FX_CREDIT_URL, ECB_ARCHIVE_SOURCE_ID
} from '../../registry/sourceRegistry.js';

const INSTRUMENT = Object.freeze({ instrumentId: 'FX:USD/INR', type: 'FX', currency: 'INR', displayName: 'USD/INR' });
const MAX_RESPONSE_BYTES = 32 * 1024;
const MAX_OBSERVATIONS = 90;
const DAY_MS = 86400000;
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function crossRate(usdPerEur, inrPerEur) {
  const rate = inrPerEur / usdPerEur;
  if (!Number.isFinite(usdPerEur) || usdPerEur <= 0 || !Number.isFinite(inrPerEur) || inrPerEur <= 0 ||
      !Number.isFinite(rate) || rate <= 0) {
    throw new Error('Invalid ECB EUR legs');
  }
  return rate;
}

function readDecimal(value) {
  return typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
}

function datedObservation(date, rate, startDate, endDate, now) {
  if (!evaluateEcbFxObservation(date, now) || date < startDate || date > endDate) {
    throw new Error('ECB fixing outside the requested date range');
  }
  return { date, rate };
}

function readAllRatesToday(body, startDate, endDate, now) {
  if (body?.base !== 'EUR' || body.amount !== 1 || !isRecord(body.rates)) {
    throw new Error('AllRatesToday returned an unexpected reference series');
  }
  const input = startDate ? Object.entries(body.rates) : [[body.date, body.rates]];
  if (!input.length || input.length > MAX_OBSERVATIONS) {
    throw new Error('AllRatesToday returned an invalid number of ECB fixings');
  }
  return input.map(([date, legs]) => {
    if (!isRecord(legs) || Object.keys(legs).length !== 2 || !Object.hasOwn(legs, 'USD') || !Object.hasOwn(legs, 'INR')) {
      throw new Error('AllRatesToday must return exactly the USD and INR legs');
    }
    return datedObservation(date, crossRate(legs.USD, legs.INR), startDate ?? '1999-01-04', endDate, now);
  }).sort((left, right) => left.date.localeCompare(right.date));
}

function readArchive(body, startDate, endDate, now) {
  // The archive can finish a newer verification while this read is in flight.
  if (body?.schemaVersion !== 1 || body.instrument !== INSTRUMENT.instrumentId || body.referenceProvider !== 'ecb' ||
      !Number.isSafeInteger(body.checkedAt) || body.checkedAt <= 0 || body.checkedAt > Date.now() ||
      !Array.isArray(body.observations) || !body.observations.length || body.observations.length > MAX_OBSERVATIONS) {
    throw new Error('Unexpected ECB archive envelope');
  }
  const observations = [];
  for (const item of body.observations) {
    if (!isRecord(item) || (observations.length && item.date <= observations.at(-1).date)) {
      throw new Error('ECB archive fixings must be ordered and unique');
    }
    const rate = crossRate(readDecimal(item.usdPerEur), readDecimal(item.inrPerEur));
    observations.push(datedObservation(item.date, rate, startDate, endDate, now));
  }
  if (body.checkedAt < Date.parse(observations.at(-1).date)) {
    throw new Error('ECB archive check predates its newest fixing');
  }
  return observations;
}

async function fetchDelivery(sourceId, url, history, read, { signal, now, fetchImpl = fetch }) {
  const request = { sourceId, action: 'BROWSER_FETCH', kind: 'FX_REFERENCE', url, instrument: INSTRUMENT };
  const source = getMarketSource(sourceId);
  const fromArchive = sourceId === ECB_ARCHIVE_SOURCE_ID;
  return acquireQualifiedReference(request, async deadline => {
    let transportStatus;
    const body = await boundedMarketJson(url, {
      signal: deadline, maxBytes: MAX_RESPONSE_BYTES,
      fetchImpl: async (endpoint, fetchOptions) => {
        const response = await fetchImpl(endpoint, {
          ...fetchOptions, credentials: 'omit', redirect: 'error', cache: 'no-store'
        });
        transportStatus = response?.status;
        return response;
      }
    });
    const observations = read(body);
    const { date, rate } = observations.at(-1);
    const checkedAt = fromArchive ? body.checkedAt : now;
    const { receiptState, ...classification } = evaluateEcbFxObservation(date, now);
    const { receipt, errors } = createSourceReceipt({
      sourceId, publisher: source.publisher, accessMode: source.accessMode, rights: source.rights,
      state: history || fromArchive ? 'HISTORICAL' : receiptState, validity: 'VALID',
      providerClockGranularity: 'day', providerAsOf: date,
      requestedAt: fromArchive ? null : new Date(now).toISOString(),
      checkedAt: new Date(checkedAt).toISOString(),
      originalUrl: url, transportStatus, dataVersion: fromArchive ? 'ecb-archive-v1' : 'ecb-compat-json'
    });
    if (!receipt) throw new Error('ECB FX receipt rejected: ' + errors.join(', '));
    const payload = { base: 'USD', quote: 'INR', date, rate, referenceProvider: 'ecb', deliverySource: sourceId };
    const result = { ...payload, ...classification, receipt, checkedAt, payload };
    return { observations, result };
  }, { signal, project: ({ result }) => projectReferenceObservation(request, result, result.rate) });
}

export async function fetchAllRatesTodayUsdInr(options) {
  const today = new Date(options.now).toISOString().slice(0, 10);
  const { result } = await fetchDelivery(ALL_RATES_TODAY_FX_SOURCE_ID, allRatesTodayUsdInrUrl(), false,
    body => readAllRatesToday(body, null, today, options.now), options);
  return result;
}

export async function fetchAllRatesTodayUsdInrHistory(startDate, endDate, options) {
  const url = allRatesTodayUsdInrUrl(startDate + '..' + endDate);
  const { observations, result } = await fetchDelivery(ALL_RATES_TODAY_FX_SOURCE_ID, url, true,
    body => readAllRatesToday(body, startDate, endDate, options.now), options);
  return { series: observations, receipt: result.receipt };
}

/** Returns null without a request when the pilot has no approved origin. */
export async function fetchEcbUsdInrArchive(days, options) {
  const url = ecbUsdInrArchiveUrl(days);
  if (!url) return null;
  const endDate = new Date(options.now).toISOString().slice(0, 10);
  const startDate = subtractCalendarDays(endDate, days);
  return fetchDelivery(ECB_ARCHIVE_SOURCE_ID, url, true, body => readArchive(body, startDate, endDate, options.now), options);
}

/** Allow closed days at the boundaries and preserve gaps inside the retained series. */
export function archiveCoversEcbHorizon(series, startDate, now) {
  let firstFixing = Date.parse(startDate);
  while (!isEcbFixingDay(new Date(firstFixing).toISOString().slice(0, 10))) firstFixing += DAY_MS;
  return series[0].date <= new Date(firstFixing).toISOString().slice(0, 10) &&
    evaluateEcbFxObservation(series.at(-1).date, now)?.missedExpectedFixings === 0;
}
