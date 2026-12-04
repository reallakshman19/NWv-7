import { selectHeadlineIndexBoard } from '../indices/headlineIndexResolution.js';

export const INDEX_HISTORY_SESSIONS = 30;
export const INDEX_CSV_MAX_BYTES = 256 * 1024;
export const INDEX_CSV_HEADER = 'instrument_id,date,close';
const knownIds = new Set(selectHeadlineIndexBoard().map(index => index.instrumentId));
const indiaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
});

// The three supported fields never contain a comma, newline, or escaped quote.
// Accept simple quoted fields (as spreadsheet exporters may emit) but not extra columns.
const csvFields = line => line.split(',').map(part => part.trim().replace(/^"([^"]*)"$/, '$1').trim());

function currentIndiaDate() {
  const { year, month, day } = Object.fromEntries(indiaDate.formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${year}-${month}-${day}`;
}

export function parseIndexHistory(csv, instrumentId, today = currentIndiaDate()) {
  if (!knownIds.has(instrumentId)) throw new Error('Select a supported index first.');
  if (typeof csv !== 'string' || new TextEncoder().encode(csv).length > INDEX_CSV_MAX_BYTES) {
    throw new Error('Choose a CSV of 256 KB or less.');
  }
  const lines = csv.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  if (csvFields(lines[0]).join(',').toLowerCase() !== INDEX_CSV_HEADER) {
    throw new Error('Start the CSV with instrument_id,date,close.');
  }
  const seen = new Set();
  const points = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const invalid = reason => { throw new Error(`Row ${i + 1}: ${reason}`); };
    const fields = csvFields(lines[i]);
    if (fields.length !== 3) invalid('expected an index ID, date and closing level.');
    const [id, date, exact] = fields;
    if (id !== instrumentId) invalid(`index must be ${instrumentId}.`);
    const millis = Date.parse(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(millis)
      || new Date(millis).toISOString().slice(0, 10) !== date || date < '1900-01-01' || date > today) {
      invalid('use an existing session date in YYYY-MM-DD, no later than today in India.');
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
  points.sort((a, b) => a.date.localeCompare(b.date));
  return points.slice(-INDEX_HISTORY_SESSIONS);
}
