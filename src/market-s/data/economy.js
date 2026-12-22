import { getJson, getText, isIsoDate } from './http.js';

export const BIS_URL = 'https://stats.bis.org/api/v1/data/WS_CBPOL/D.IN+US?lastNObservations=1&format=csv';
export const worldBankUrl = indicator => `https://api.worldbank.org/v2/country/IND/indicator/${indicator}?format=json&per_page=5`;
export const INDICATORS = Object.freeze({
  inflation: { id: 'FP.CPI.TOTL.ZG', label: 'Inflation, yearly', page: 'https://data.worldbank.org/indicator/FP.CPI.TOTL.ZG?locations=IN' },
  growth: { id: 'NY.GDP.MKTP.KD.ZG', label: 'GDP growth', page: 'https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG?locations=IN' },
});

/** Splits one CSV line, keeping commas inside quotes. */
function cells(line) {
  const out = [''];
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) out.push('');
    else out[out.length - 1] += char;
  }
  return out;
}

export function parseBisRates(text) {
  const [head, ...lines] = String(text).trim().split(/\r?\n/);
  const names = cells(head);
  const column = name => names.indexOf(name);
  const area = column('REF_AREA'), period = column('TIME_PERIOD'), observed = column('OBS_VALUE');
  if (area < 0 || period < 0 || observed < 0) throw new Error('sent an unexpected table');
  const rates = {};
  for (const line of lines) {
    const row = cells(line), percent = Number(row[observed]);
    if (['IN', 'US'].includes(row[area]) && isIsoDate(row[period]) && Number.isFinite(percent) && row[observed] !== '' &&
        percent >= -2 && percent <= 30) rates[row[area]] = { percent, date: row[period] };
  }
  if (!rates.IN && !rates.US) throw new Error('sent no policy rates');
  return rates;
}
export const bisAsOf = rates => Math.max(...Object.values(rates).map(row => Date.parse(row.date)));

export function parseWorldBank(payload) {
  const row = Array.isArray(payload?.[1]) ? payload[1].find(item => typeof item?.value === 'number' && /^\d{4}$/.test(item.date)) : null;
  if (!row || row.countryiso3code !== 'IND') throw new Error('sent no figure for India');
  return { percent: row.value, year: Number(row.date) };
}

export const policySource = { id: 'bis', label: 'Bank for International Settlements', load: async ({ signal }) => parseBisRates(await getText('bis', BIS_URL, signal)) };
export const worldBankSource = name => ({
  id: 'world-bank', label: 'World Bank', load: async ({ signal }) => parseWorldBank(await getJson('world-bank', worldBankUrl(INDICATORS[name].id), signal)),
});
