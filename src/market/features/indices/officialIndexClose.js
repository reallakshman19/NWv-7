import {parseCatalogueCsv} from '../catalog/instrumentMaster.js';
import {validDay} from '../history/historyQuality.js';
import {NSE_DASHBOARD_INDICES} from './nseDashboardIndices.js';

export const MAX_OFFICIAL_INDEX_CLOSE_BYTES = 512 * 1024;

const SOURCE = 'NSE Indices · Closing CSV';
const HEADERS = [
  'Index Name', 'Index Date', 'Open Index Value', 'High Index Value', 'Low Index Value',
  'Closing Index Value', 'Points Change', 'Change(%)', 'Volume', 'Turnover (Rs. Cr.)', 'P/E', 'P/B', 'Div Yield',
];
const DASHBOARD_BY_NAME = new Map(NSE_DASHBOARD_INDICES.flatMap(index => [
  [index.name, index],
  ...(index.cashName ? [[index.cashName, index]] : []),
]));
const DECIMAL = /^[+-]?\d+(?:\.\d+)?$/;
const FILE_NAME = /^ind_close_all_(\d{2})(\d{2})(\d{4})(?: \([1-9]\d*\))?\.csv$/;

function decimal(text) {
  if (!DECIMAL.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) && Number.isSafeInteger(Math.trunc(value)) ? value : null;
}

function positive(text) {
  const value = decimal(text);
  return value > 0 ? value : null;
}

export function parseLocalOfficialCloseFile(bytes, {day, fileName} = {}) {
  const match = typeof fileName === 'string' && FILE_NAME.exec(fileName);
  if (!match || match[0] !== fileName) throw new Error('Unrecognized NSE closing CSV filename');
  const [, date, month, year] = match;
  const reportDay = `${year}-${month}-${date}`;
  if (!validDay(reportDay) || (day !== undefined && !validDay(day))) throw new Error('Choose a valid NSE closing report date');
  if (day !== undefined && day !== reportDay) throw new Error('NSE closing CSV filename does not match the selected date');
  const publisherFileName = `ind_close_all_${date}${month}${year}.csv`;
  if (!(bytes instanceof ArrayBuffer) && !ArrayBuffer.isView(bytes)) throw new Error('Expected the original CSV bytes');
  if (!bytes.byteLength || bytes.byteLength > MAX_OFFICIAL_INDEX_CLOSE_BYTES) throw new Error('Invalid NSE closing CSV size');

  const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
  const [header, ...reportRows] = parseCatalogueCsv(text);
  const columns = new Map(header?.map((name, index) => [name.trim(), index]));
  if (header?.length !== HEADERS.length || columns.size !== HEADERS.length || HEADERS.some(name => !columns.has(name))) {
    throw new Error('Unrecognized NSE closing CSV header');
  }

  const expectedDate = `${date}-${month}-${year}`;
  const selected = new Map();
  for (const row of reportRows) {
    if (row.length !== HEADERS.length) throw new Error('Invalid NSE closing CSV row width');
    const cell = name => row[columns.get(name)].trim();
    if (cell('Index Date') !== expectedDate) throw new Error('NSE closing CSV contains an unexpected report date');

    const sourceName = cell('Index Name');
    if (!sourceName) throw new Error('NSE closing CSV row is missing its index name');
    const index = DASHBOARD_BY_NAME.get(sourceName.toUpperCase());
    if (!index) continue;
    if (selected.has(index.id)) throw new Error(`${index.name} appears more than once in the NSE closing CSV`);

    const publishedClose = cell('Closing Index Value');
    const value = positive(publishedClose);
    if (value === null) throw new Error(`${index.name} has an invalid published close`);
    selected.set(index.id, {
      id:index.id, name:index.name, value, publishedClose,
      date:reportDay, asOf:null, kind:'close', source:SOURCE,
      open:positive(cell('Open Index Value')), high:positive(cell('High Index Value')), low:positive(cell('Low Index Value')),
      changePercent:decimal(cell('Change(%)')),
      pe:index.volatility ? null : decimal(cell('P/E')),
      pb:index.volatility ? null : decimal(cell('P/B')),
      dividendYield:index.volatility ? null : decimal(cell('Div Yield')),
    });
  }

  if (!selected.size) throw new Error('NSE closing CSV contains no matching dashboard indices');
  return {day:reportDay, fileName:publisherFileName, blob:new Blob([bytes], {type:'text/csv'}), rows:[...selected.values()]};
}
