import { selectHeadlineIndexBoard } from '../indices/headlineIndexResolution.js';

export const INDEX_HISTORY_SESSIONS = 30;
export const INDEX_CSV_MAX_BYTES = 256 * 1024;
export const INDEX_CSV_HEADER = 'instrument_id,date,close';
const knownIds = new Set(selectHeadlineIndexBoard().map(index => index.instrumentId));
const indiaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
});

function currentIndiaDate() {
  const { year, month, day } = Object.fromEntries(indiaDate.formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${year}-${month}-${day}`;
}

export function readIndexCsv(csv) {
  if (typeof csv !== 'string' || new TextEncoder().encode(csv).length > INDEX_CSV_MAX_BYTES) {
    throw new Error('Choose a CSV of 256 KB or less.');
  }
  const source = csv.replace(/^\uFEFF/, '');
  // A quoted cell can contain commas, escaped quotes and newlines.
  const cell = /[\t ]*(?:"((?:[^"]|"")*)"[\t ]*|([^",\r\n]*))(?:(,)|(\r\n|\r|\n)|$)/y;
  const records = [];
  let cells = [], row = 1, recordStart = 1, endWithComma = false;
  while (cell.lastIndex < source.length) {
    const token = cell.exec(source);
    if (!token || !token[0]) throw new Error(`Row ${row}: malformed CSV. Check the commas and quotes.`);
    cells.push((token[1]?.replaceAll('""', '"') ?? token[2]).trim());
    row += (token[0].match(/\r\n|\r|\n/g) ?? []).length;
    endWithComma = Boolean(token[3]);
    if (!endWithComma) {
      if (cells.length > 1 || cells[0]) records.push({ cells, row: recordStart });
      cells = [];
      recordStart = row;
    }
  }
  if (endWithComma) records.push({ cells: [...cells, ''], row: recordStart });
  const header = records.shift()?.cells ?? [];
  if (header.length < 2 || header.every(name => !name)) {
    throw new Error('Start the CSV with a header row containing date and close columns.');
  }
  if (header.length > 64) throw new Error('Choose a CSV with no more than 64 columns.');
  return { header, rows: records };
}

export function isIndexCsvTemplate({ header }) {
  return header.length === 3 && INDEX_CSV_HEADER.split(',').every((name, i) => header[i].toLowerCase() === name);
}

export function parseMappedIndexHistory({ header, rows }, instrumentId, { dateColumn, closeColumn, dateFormat }, today = currentIndiaDate()) {
  if (!knownIds.has(instrumentId)) throw new Error('Select a supported index first.');
  if (dateColumn === closeColumn || ![dateColumn, closeColumn].every(index =>
    Number.isInteger(index) && index >= 0 && index < header.length)) {
    throw new Error('Choose different columns for the date and closing level.');
  }
  const idColumns = header.flatMap((name, i) => name.toLowerCase() === 'instrument_id' ? [i] : []);
  if (idColumns.length > 1) throw new Error('Use only one instrument_id column.');
  const idColumn = idColumns[0];
  if (idColumn === dateColumn || idColumn === closeColumn) throw new Error('Select date and close columns other than instrument_id.');
  const seen = new Set();
  const points = [];
  for (const { cells, row } of rows) {
    const invalid = reason => { throw new Error(`Row ${row}: ${reason}`); };
    if (cells.length !== header.length) invalid(`expected ${header.length} columns. Quote any value that contains commas.`);
    if (idColumn !== undefined && cells[idColumn] !== instrumentId) invalid(`index must be ${instrumentId}.`);
    let date = cells[dateColumn];
    const exact = cells[closeColumn];
    if (dateFormat === 'dmy') date = date.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1');
    const millis = Date.parse(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(millis)
      || new Date(millis).toISOString().slice(0, 10) !== date || date < '1900-01-01' || date > today
      || (dateFormat === 'dmy' && date === cells[dateColumn])) {
      invalid(`use ${dateFormat === 'dmy' ? 'DD/MM/YYYY' : 'YYYY-MM-DD'} and a valid date no later than today in India.`);
    }
    if (seen.has(date)) invalid(`duplicate date ${date}. Include one close per date.`);
    const value = Number(exact);
    if (!/^\d{1,12}(?:\.\d{1,8})?$/.test(exact) || value <= 0) {
      invalid('use a positive closing level without commas or currency symbols (up to 8 decimal places).');
    }
    seen.add(date);
    points.push({ date, value, exact });
  }
  if (points.length < 2) throw new Error('Include at least two dated closing levels to draw a trend.');
  return points.sort((a, b) => a.date.localeCompare(b.date)).slice(-INDEX_HISTORY_SESSIONS);
}

export function parseIndexHistory(csv, instrumentId, today) {
  const table = readIndexCsv(csv);
  if (!isIndexCsvTemplate(table)) throw new Error('Start the CSV with instrument_id,date,close.');
  return parseMappedIndexHistory(table, instrumentId, { dateColumn: 1, closeColumn: 2, dateFormat: 'iso' }, today);
}

const cacheKey = id => 'nw7.index-history.v1.' + id;

export function readRememberedIndexHistory(storage, id) {
  try {
    const csv = storage.getItem(cacheKey(id));
    return csv ? parseIndexHistory(csv, id) : null;
  } catch {
    // Unavailable or corrupt storage must not prevent a new session-only import.
    return null;
  }
}

export function rememberIndexHistory(storage, id, points) {
  if (!knownIds.has(id)) throw new Error('Unknown index.');
  if (!points) {
    storage.removeItem(cacheKey(id));
    return;
  }
  const csv = [INDEX_CSV_HEADER, ...points.map(point => `${id},${point.date},${point.exact}`)].join('\n');
  parseIndexHistory(csv, id);
  storage.setItem(cacheKey(id), csv);
}
