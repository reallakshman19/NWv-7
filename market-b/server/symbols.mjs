/** Everything that can be looked up: shares, indices, futures, commodities, world symbols, currency pairs, metals and coins. */
import { CURRENCIES } from '../../src/market-s/data/rates.js';
import { METALS } from '../../src/market-s/data/metals.js';
import { COINS } from '../../src/market-s/data/crypto.js';
import { dayNumber, istDate } from './clock.mjs';

const SHARE_TYPES = { NSE_EQ: new Set(['EQ', 'BE', 'BZ', 'SM', 'ST']), BSE_EQ: new Set(['A', 'B', 'X', 'XT', 'T', 'M', 'MT', 'Z', 'P']) };
/** What trades beside the shares on NSE. It has a price and a place in a portfolio, but it is no share: scans and breadth leave it out. */
const PAPERS = Object.freeze({ GB: 'Gold bond', RR: 'Property trust', IV: 'Infrastructure trust', GS: 'Government bond', TB: 'Treasury bill', SG: 'State loan', E1: 'Partly paid share' });
const TRUSTS = new Set(['GB', 'RR', 'IV']);
/** What kind of paper it is, or null for a share. */
export const paperOf = row => (row?.segment === 'NSE_EQ' && !SHARE_TYPES.NSE_EQ.has(row.type) ? PAPERS[row.type] ?? 'Bond' : null);
export const isShareRow = row => row?.segment === 'NSE_EQ' && !paperOf(row);
const KEEP = new Set(['NSE_EQ', 'BSE_EQ', 'NSE_INDEX', 'BSE_INDEX', 'NSE_FO', 'BSE_FO', 'MCX_FO', 'GLOBAL_INDEX', 'GLOBAL_INDICATOR']);
const EXCHANGE_OF = { NSE_EQ: 'NSE', BSE_EQ: 'BSE', NSE_INDEX: 'NSE index', BSE_INDEX: 'BSE index', NSE_FO: 'NSE future', BSE_FO: 'BSE future', MCX_FO: 'MCX future', GLOBAL_INDEX: 'World', GLOBAL_INDICATOR: 'World' };
export const NIFTY = 'NSE_INDEX|Nifty 50';

export const pairKey = (base, quote) => `FX|${base}/${quote}`;
const own = [
  ...Object.keys(CURRENCIES).filter(code => code !== 'INR').map(code => ({ key: pairKey(code, 'INR'), symbol: code + '/INR', name: `${CURRENCIES[code]} in rupees`, kind: 'Currency' })),
  ...Object.keys(CURRENCIES).filter(code => !['OMR', 'INR'].includes(code)).map(code => ({ key: pairKey(code, 'OMR'), symbol: code + '/OMR', name: `${CURRENCIES[code]} in rials`, kind: 'Currency' })),
  ...Object.entries(METALS).map(([code, metal]) => ({ key: 'METAL|' + code, symbol: metal.name, name: `${metal.name}, world price in rupees a ${metal.unit}`, kind: 'Metal' })),
  ...Object.entries(COINS).map(([code, name]) => ({ key: 'COIN|' + code, symbol: code, name: name + ', in US dollars', kind: 'Coin' })),
];

export function rowOf(raw, seen) {
  const { segment, instrument_type: type } = raw;
  if (!KEEP.has(segment) || !raw.instrument_key || (segment === 'BSE_EQ' && !SHARE_TYPES.BSE_EQ.has(type))) return null;
  // The world file also files the crude and currency lines under "indicator".
  return [raw.instrument_key, segment, String(raw.trading_symbol || raw.name), String(raw.name || raw.trading_symbol), raw.isin || null, type || null,
    raw.expiry ? dayNumber(istDate(raw.expiry)) : null, raw.strike_price || null, raw.lot_size ?? null,
    raw.underlying_key || null, raw.cas_eligible ? 1 : 0, seen, raw.exchange_token ? String(raw.exchange_token) : null];
}

export function createSymbols({ store, upstox, clock, book, fundOf = () => null }) {
  let shares = [], papers = [], futures = [], indices = [], searchable = [], byKey = new Map(), bySymbol = new Map(), byIndexName = new Map(), byIsin = new Map(), onBse = new Map(), optionUnders = [];

  function load() {
    const today = dayNumber(clock.today());
    const rows = store.all("SELECT * FROM instruments WHERE type NOT IN ('CE','PE') OR type IS NULL");
    byKey = new Map(rows.map(row => [row.key, row]));
    shares = rows.filter(isShareRow); papers = rows.filter(paperOf);
    // A share wins when a bond of the same company has the same name or number.
    bySymbol = new Map([...papers, ...shares].map(row => [row.symbol, row]));
    const onNse = new Set(shares.map(row => row.isin));
    const bse = rows.filter(row => row.segment === 'BSE_EQ');
    byIsin = new Map([...bse, ...papers, ...shares].map(row => [row.isin, row]));
    onBse = new Map(bse.flatMap(row => [[row.symbol.toUpperCase(), row], ...(row.code ? [[row.code, row]] : [])]));
    indices = rows.filter(row => /_INDEX$|^GLOBAL/.test(row.segment));
    byIndexName = new Map(rows.filter(row => row.segment === 'NSE_INDEX').flatMap(row => [row.name, row.symbol, row.key.split('|')[1]].map(name => [name.toUpperCase(), row])));
    futures = rows.filter(row => row.type === 'FUT' && row.expiry >= today).sort((a, b) => a.expiry - b.expiry || a.symbol.localeCompare(b.symbol));
    optionUnders = store.all("SELECT underlying AS key, segment, MIN(name) AS name, MIN(expiry) AS next FROM instruments WHERE type='CE' AND expiry>=? GROUP BY underlying, segment", today);
    searchable = [
      ...indices.map(row => entry(row, 0)), ...own.map(row => ({ ...row, rank: 1 })), ...shares.map(row => entry(row, 2)),
      ...futures.map(row => entry(row, 4)), ...bse.map(row => entry(row, onNse.has(row.isin) ? 6 : 3)),
      ...papers.map(row => entry(row, TRUSTS.has(row.type) ? 3 : 7)),
    ];
  }
  const entry = (row, rank) => ({ key: row.key, symbol: row.symbol, name: row.name, kind: paperOf(row) ?? EXCHANGE_OF[row.segment] ?? row.segment, ...(paperOf(row) ? { paper: true } : {}), isin: row.isin ?? undefined, expiry: row.expiry ?? undefined, rank });

  async function refresh() {
    const seen = dayNumber(clock.today());
    const counts = [];
    for (const exchange of ['NSE', 'BSE', 'MCX', 'GLOBAL']) {
      const rows = (await upstox.instruments(exchange)).map(raw => rowOf(raw, seen)).filter(Boolean);
      if (exchange === 'NSE' && rows.length < 5_000) throw new Error('The NSE symbol list looks incomplete');
      store.together(() => { for (const row of rows) store.run('INSERT OR REPLACE INTO instruments VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', ...row); });
      counts.push(`${exchange} ${rows.length.toLocaleString('en-IN')}`);
    }
    // Contracts that ended are of no use. Shares that vanished stay two weeks, in case the list was short that day.
    store.run('DELETE FROM instruments WHERE expiry IS NOT NULL AND expiry<?', seen);
    load();
    return counts.join(', ');
  }

  const simple = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function search(text, limit = 12) {
    const query = simple(text), words = query.split(' ').filter(Boolean);
    if (!words.length) return [];
    const found = [];
    for (const item of searchable) {
      const symbol = simple(item.symbol), name = ' ' + simple(item.name);
      let score;
      if (symbol === query) score = 0;
      else if (symbol.replaceAll(' ', '').startsWith(query.replaceAll(' ', ''))) score = 10;
      else if (words.every(word => (' ' + symbol + name).includes(' ' + word))) score = 20;
      else continue;
      const quote = book.get(item.key);
      const traded = quote?.v && quote.ltp ? Math.min(9, Math.log10(quote.v * quote.ltp + 1) / 1.5) : 0;
      found.push([score + item.rank * 2 - traded, item]);
    }
    return found.sort((a, b) => a[0] - b[0] || a[1].symbol.length - b[1].symbol.length).slice(0, limit).map(([, item]) => item);
  }

  return {
    load, refresh, search,
    get: key => (String(key).startsWith('FUND|') ? fundOf(key) : null) ?? byKey.get(key) ?? store.get('SELECT * FROM instruments WHERE key=?', key) ?? own.find(item => item.key === key) ?? null,
    shares: () => shares, /** Gold bonds, property trusts and infrastructure trusts. */ trusts: () => papers.filter(row => TRUSTS.has(row.type)), indices: () => indices, futures: () => futures,
    bySymbol: symbol => bySymbol.get(symbol) ?? null, byIsin: isin => byIsin.get(isin) ?? null, onBse: text => onBse.get(String(text).toUpperCase()) ?? null, indexByName: name => byIndexName.get(String(name).toUpperCase()) ?? null,
    optionUnders: () => optionUnders,
    expiries: key => store.all("SELECT DISTINCT expiry FROM instruments WHERE underlying=? AND type='CE' AND expiry>=? ORDER BY expiry", key, dayNumber(clock.today())).map(row => row.expiry),
    /** Shares that also have futures: the most traded ones, and the first to get their history. */
    withFutures: () => new Set(futures.filter(row => row.segment === 'NSE_FO' && row.underlying?.startsWith('NSE_EQ')).map(row => row.underlying)),
    count: () => searchable.length,
  };
}
