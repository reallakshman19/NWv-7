import { createSourceReceipt, isSourceClock } from '../../contracts/sourceReceipt.js';
import { acquireQualifiedReference, projectReferenceObservation } from '../../services/referenceAcquisition.js';
import { evaluateEcbFxObservation } from './fxFreshness.js';

export const ECB_FX_SOURCE_ID = 'ecb-fx-reference';
const ECB_EXR_URL = 'https://data-api.ecb.europa.eu/service/data/EXR/D.USD+INR.EUR.SP00.A';
const CSV_OPTIONS = 'detail=dataonly&format=csvdata';
const LATEST_URL = ECB_EXR_URL + '?lastNObservations=2&' + CSV_OPTIONS;
const CSV_HEADER = 'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE';
const MAX_CSV_BYTES = 1024 * 1024;
const MAX_HISTORY_SPAN_MS = 90 * 24 * 60 * 60 * 1000;

/** @typedef {{ date: string, rate: number }} RateObservation */
/** @typedef {{ signal?: AbortSignal, fetchImpl: typeof fetch, now: number }} EcbFetchOptions */

/** Reads an ECB CSV body without allowing an unbounded history response. */
async function readBoundedCsv(response) {
  if (Number(response.headers?.get('content-length')) > MAX_CSV_BYTES) {
    throw new Error('ECB FX response exceeds the CSV byte limit');
  }
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).length > MAX_CSV_BYTES) {
      throw new Error('ECB FX response exceeds the CSV byte limit');
    }
    return text;
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      length += value.byteLength;
      if (length > MAX_CSV_BYTES) {
        await reader.cancel();
        throw new Error('ECB FX response exceeds the CSV byte limit');
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

/** Pairs verified daily INR/EUR and USD/EUR observations on the same ECB source date. */
function parseEcbRates(csv, startDate, endDate, now) {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  if (header !== CSV_HEADER) throw new Error('Unexpected ECB FX CSV header');
  /** @type {{ INR: Map<string, number>, USD: Map<string, number> }} */
  const byCurrency = { INR: new Map(), USD: new Map() };
  for (const row of rows) {
    const fields = row.split(',');
    const [key, frequency, currency, denominator, type, suffix, date, value] = fields;
    if (fields.length !== 8 || (currency !== 'USD' && currency !== 'INR') ||
        key !== 'EXR.D.' + currency + '.EUR.SP00.A' || frequency !== 'D' ||
        denominator !== 'EUR' || type !== 'SP00' || suffix !== 'A') {
      throw new Error('Unexpected series in ECB USD/INR response');
    }
    if (!evaluateEcbFxObservation(date, now) || date < startDate || date > endDate) {
      throw new Error('ECB FX observation outside the requested date range');
    }
    const rate = Number(value);
    if (!/^\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(rate) || rate <= 0) {
      throw new Error('ECB FX response contains an invalid exchange rate');
    }
    const existingRate = byCurrency[currency].get(date);
    if (existingRate !== undefined && existingRate !== rate) {
      throw new Error('Conflicting ECB FX observations for ' + currency + ' on ' + date);
    }
    byCurrency[currency].set(date, rate);
  }

  /** @type {RateObservation[]} */
  const observations = [];
  for (const [date, inr] of byCurrency.INR) {
    const usd = byCurrency.USD.get(date);
    if (usd === undefined) continue;
    const rate = inr / usd;
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('Invalid ECB USD/INR cross-rate');
    observations.push({ date, rate });
  }
  if (!observations.length) throw new Error('ECB returned no matching USD and INR reference dates');
  return observations.sort((left, right) => left.date.localeCompare(right.date));
}

/** Requests bounded ECB observations and qualifies the most recent paired date as a reference. */
async function fetchEcbReference(url, startDate, endDate, { signal, fetchImpl, now }) {
  const request = {
    sourceId: ECB_FX_SOURCE_ID, action: 'BROWSER_FETCH', kind: 'FX_REFERENCE', url,
    instrument: { instrumentId: 'FX:USD/INR', type: 'FX', currency: 'INR', displayName: 'USD/INR' },
  };
  return acquireQualifiedReference(request, async deadline => {
    const response = await fetchImpl(url, { signal: deadline });
    if (!response.ok) {
      throw Object.assign(new Error('ECB FX request failed with HTTP ' + response.status), { status: response.status });
    }
    const observations = parseEcbRates(await readBoundedCsv(response), startDate, endDate, now);
    const { date, rate } = observations[observations.length - 1];
    const { receiptState, ...classification } = evaluateEcbFxObservation(date, now);
    const receiptResult = createSourceReceipt({
      sourceId: ECB_FX_SOURCE_ID, publisher: 'European Central Bank',
      accessMode: 'DIRECT_ON_DEMAND', rights: 'BROWSER_DIRECT_CONDITIONAL',
      state: receiptState, validity: 'VALID', providerClockGranularity: 'day', providerAsOf: date,
      requestedAt: new Date(now).toISOString(), checkedAt: new Date().toISOString(),
      originalUrl: url, transportStatus: response.status, dataVersion: 'ecb-exr-sdmx-csv',
    });
    if (!receiptResult.ok) throw new Error('ECB FX receipt rejected: ' + receiptResult.errors.join(', '));
    const payload = { base: 'USD', quote: 'INR', rate, date, referenceProvider: 'ecb', deliverySource: ECB_FX_SOURCE_ID };
    return { observations, result: { ...payload, ...classification, receipt: receiptResult.receipt, checkedAt: now, payload } };
  }, {
    signal, project: ({ result }) => projectReferenceObservation(request, result, result.rate),
  });
}

/** Returns the latest qualified same-day ECB daily USD/INR cross and its source receipt. */
export async function fetchEcbUsdInr(/** @type {EcbFetchOptions} */ options) {
  const today = new Date(options.now).toISOString().slice(0, 10);
  const { result } = await fetchEcbReference(LATEST_URL, '1999-01-04', today, options);
  return result;
}

/** Builds the ECB daily USD/INR history request for a validated inclusive ISO date range. */
export function ecbUsdInrHistoryUrl(startDate, endDate) {
  if (!isSourceClock(startDate, 'day') || !isSourceClock(endDate, 'day') || startDate > endDate) {
    throw new Error('Invalid ECB FX history date range');
  }
  if (Date.parse(endDate) - Date.parse(startDate) > MAX_HISTORY_SPAN_MS) {
    throw new Error('ECB FX history date range exceeds 90 days');
  }
  return ECB_EXR_URL + '?startPeriod=' + startDate + '&endPeriod=' + endDate + '&' + CSV_OPTIONS;
}

/** Returns chronologically sorted ECB USD/INR crosses for the requested observation dates. */
export async function fetchEcbUsdInrHistory(startDate, endDate, /** @type {EcbFetchOptions} */ options) {
  const url = ecbUsdInrHistoryUrl(startDate, endDate);
  const { observations } = await fetchEcbReference(url, startDate, endDate, options);
  return observations;
}
