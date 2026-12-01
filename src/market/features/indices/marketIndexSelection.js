import {
  canonicalIndexId as legacyIndexId,
  getQualifiedIndexRows
} from '../../../services/marketQuotePolicy.js';

const EXTRA_ALIASES = new Map([
  ['^BSE500', 'BSE:BSE500'], ['BSE500', 'BSE:BSE500'], ['SPBSE500', 'BSE:BSE500'],
  ['^CNXFMCG', 'NSE:NIFTYFMCG'], ['NIFTYFMCG', 'NSE:NIFTYFMCG'],
  ['^CNXENERGY', 'NSE:NIFTYENERGY'], ['NIFTYENERGY', 'NSE:NIFTYENERGY'],
  ['^CNXMETAL', 'NSE:NIFTYMETAL'], ['NIFTYMETAL', 'NSE:NIFTYMETAL'],
  ['^FTSE', 'GB:FTSE100'], ['FTSE100', 'GB:FTSE100']
]);
const NAMESPACES = new Set(['NSE', 'BSE', 'US', 'JP', 'HK', 'GB']);
const SECTOR_IDS = new Set([
  'index:NSE:BANKNIFTY', 'index:NSE:NIFTYIT', 'index:NSE:NIFTYAUTO', 'index:NSE:NIFTYPHARMA',
  'index:NSE:NIFTYFMCG', 'index:NSE:NIFTYENERGY', 'index:NSE:NIFTYMETAL'
]);
const normalize = value => String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9^&]/g, '');

function knownIndex(value) {
  const explicit = EXTRA_ALIASES.get(value);
  if (explicit) return explicit;
  const legacy = legacyIndexId({ symbol: value });
  return legacy && !legacy.startsWith('index:UNKNOWN:') ? legacy.slice('index:'.length) : null;
}

/** Market views require the symbol, declared venue and recognized name to agree. */
export function canonicalIndexId(row) {
  if (!row || typeof row !== 'object') return null;
  const rawSymbol = typeof row.symbol === 'string' ? row.symbol.trim().toUpperCase() : '';
  const qualified = /^(?:INDEX:)?(NSE|BSE|US|JP|HK|GB):([^:]+)$/.exec(rawSymbol);
  const symbol = normalize(qualified?.[2] ?? rawSymbol);
  const name = normalize(row.name);
  const exchange = normalize(row.exchange);
  const explicitVenue = NAMESPACES.has(exchange) ? exchange : null;
  const fromSymbol = knownIndex(symbol);
  const fromName = knownIndex(name);
  if ((fromSymbol && fromName && fromSymbol !== fromName) ||
      (qualified && explicitVenue && qualified[1] !== explicitVenue)) return null;

  const known = fromSymbol || (!symbol && fromName);
  if (known) {
    const [venue] = known.split(':');
    if ((explicitVenue && explicitVenue !== venue) || (qualified && qualified[1] !== venue)) return null;
    return 'index:' + known;
  }
  const key = symbol || name;
  const venue = qualified?.[1] || exchange || normalize(row.region) || 'UNKNOWN';
  return key ? `index:${venue}:${key}` : null;
}

export function isSectorIndex(row) {
  return SECTOR_IDS.has(canonicalIndexId(row));
}

export function getQualifiedMarketIndexRows(data, now) {
  return getQualifiedIndexRows(data, now).flatMap(entry => {
    const id = canonicalIndexId(entry.row);
    return id ? [{ ...entry, id }] : [];
  });
}

function compatible(oldValue, nextValue) {
  const oldKey = String(oldValue ?? '').trim().toLowerCase();
  const nextKey = String(nextValue ?? '').trim().toLowerCase();
  return !oldKey || !nextKey || oldKey === nextKey;
}

/** Retains the latest compatible observation for each exact Market identity. */
export function selectMarketIndexRows(data, now) {
  const byId = new Map();
  for (const entry of getQualifiedMarketIndexRows(data, now)) {
    const old = byId.get(entry.id);
    if (!old || (entry.time > old.time && compatible(old.row.cadence, entry.row.cadence) &&
      compatible(old.row.sourceProvider || old.row.provider, entry.row.sourceProvider || entry.row.provider))) {
      byId.set(entry.id, entry);
    }
  }
  return [...byId.values()].map(entry => entry.row);
}
