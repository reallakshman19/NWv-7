import { ecbWindow, isCalendarDate, isTargetOpen } from './ecb-calendar.js';

const ECB_EXR_URL = 'https://data-api.ecb.europa.eu/service/data/EXR/D.USD+INR.EUR.SP00.A';
const CSV_HEADER = 'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE';
const MAX_CSV_BYTES = 64 * 1024;
const TIMEOUT_MS = 8_000;

export class AcquisitionError extends Error {
  constructor(outcome, observationDate = null) {
    super('ECB acquisition: ' + outcome);
    this.outcome = outcome;
    this.observationDate = observationDate;
  }
}

async function readCsv(response) {
  if (Number(response.headers.get('content-length')) > MAX_CSV_BYTES) {
    void response.body?.cancel().catch(() => {});
    throw new AcquisitionError('oversized');
  }
  if (!response.body) throw new AcquisitionError('invalid');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let csv = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return csv + decoder.decode();
      bytes += value.byteLength;
      if (bytes > MAX_CSV_BYTES) throw new AcquisitionError('oversized');
      csv += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    if (error instanceof TypeError) throw new AcquisitionError('invalid');
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export function parseEcbFixings(csv, { startDate, endDate, expectedDate }) {
  const [header, ...rows] = csv.split(/\r?\n/);
  if (rows.at(-1) === '') rows.pop();
  if (header !== CSV_HEADER) throw new AcquisitionError('invalid');

  const byDate = new Map();
  for (const row of rows) {
    const fields = row.split(',');
    const [key, frequency, currency, denominator, type, suffix, date, value] = fields;
    if (fields.length !== 8 || (currency !== 'USD' && currency !== 'INR') ||
        key !== `EXR.D.${currency}.EUR.SP00.A` || frequency !== 'D' ||
        denominator !== 'EUR' || type !== 'SP00' || suffix !== 'A' ||
        !isCalendarDate(date) || date < startDate || date > endDate || !isTargetOpen(date) ||
        value.length > 48 || !/^\d+(?:\.\d+)?$/.test(value) ||
        !Number.isFinite(Number(value)) || Number(value) <= 0) {
      throw new AcquisitionError('invalid');
    }
    const fixing = byDate.get(date) ?? { date };
    const leg = currency === 'USD' ? 'usdPerEur' : 'inrPerEur';
    if (fixing[leg] !== undefined && fixing[leg] !== value) throw new AcquisitionError('invalid');
    fixing[leg] = value;
    byDate.set(date, fixing);
  }

  const fixings = [...byDate.values()].sort((left, right) => left.date.localeCompare(right.date));
  const latestDate = fixings.at(-1)?.date ?? null;
  if (!latestDate) throw new AcquisitionError('partial');
  for (const { usdPerEur, inrPerEur } of fixings) {
    if (usdPerEur === undefined || inrPerEur === undefined) throw new AcquisitionError('partial', latestDate);
    const cross = Number(inrPerEur) / Number(usdPerEur);
    if (!Number.isFinite(cross) || cross <= 0) throw new AcquisitionError('invalid');
  }
  if (latestDate < expectedDate) throw new AcquisitionError('late', latestDate);
  return fixings;
}

export async function fetchEcbFixings(now, { fetchImpl = fetch, timeoutMs = TIMEOUT_MS } = {}) {
  const window = ecbWindow(now);
  const url = new URL(ECB_EXR_URL);
  url.search = new URLSearchParams({
    startPeriod: window.startDate,
    endPeriod: window.endDate,
    detail: 'dataonly',
    format: 'csvdata',
  }).toString();
  const deadline = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetchImpl(url.href, {
      headers: { Accept: 'text/csv' },
      redirect: 'manual',
      cache: 'no-store',
      signal: deadline,
    });
    if (response.status !== 200) {
      void response.body?.cancel().catch(() => {});
      throw new AcquisitionError('upstream');
    }
    return parseEcbFixings(await readCsv(response), window);
  } catch (error) {
    if (deadline.aborted) throw new AcquisitionError('timeout');
    if (error instanceof AcquisitionError) throw error;
    throw new AcquisitionError('upstream');
  }
}
