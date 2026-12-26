/** Made-up prices and stand-in services. Nothing in these tests is a real market figure, and nothing goes out to the internet. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
import zlib from 'node:zlib';
import { paths } from '../server/config.mjs';

export const at = text => Date.parse(text.replace(' ', 'T') + ':00+05:30');
export const TUESDAY = '2026-12-22';

/** A clock the test moves by hand, with timers that fire as it moves. */
export function handClock(start) {
  let time = typeof start === 'number' ? start : at(start), next = 1;
  const timers = new Map();
  const settle = async () => { for (let turn = 0; turn < 12; turn += 1) await new Promise(resolve => setImmediate(resolve)); };
  return {
    now: () => time,
    setTimer: (work, ms) => { timers.set(next, { work, due: time + ms }); return next++; },
    clearTimer: id => { timers.delete(id); },
    async pass(ms) {
      const end = time + ms;
      for (;;) {
        const [id, timer] = [...timers].filter(([, item]) => item.due <= end).sort((a, b) => a[1].due - b[1].due)[0] ?? [];
        if (!timer) break;
        timers.delete(id); time = Math.max(time, timer.due); timer.work(); await settle();
      }
      time = end; await settle();
    },
    set: text => { time = at(text); },
    /** For waits inside a rate limiter: the clock jumps instead of the test waiting. */
    jump: (work, ms) => { time += ms; setImmediate(work); },
    settle,
  };
}
const folders = [];
export function tempFolder() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'market-b-test-')); folders.push(folder);
  return paths(folder);
}
// Not after each test: the program closes its files a little later, and Windows doesn't delete a file that is open.
after(() => { for (const folder of folders) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

export const SHARES = [['AAA', 'INE000A01011'], ['BBB', 'INE000B01019'], ['CCC', 'INE000C01017'], ['DDD', 'INE000D01015']].map(([symbol, isin], index) => ({
  segment: 'NSE_EQ', name: symbol + ' LIMITED', exchange: 'NSE', isin, instrument_type: 'EQ', instrument_key: 'NSE_EQ|' + isin, lot_size: 1, trading_symbol: symbol, cas_eligible: index < 2,
}));
export const EXPIRY = '2026-12-29';
const expiry = Date.parse(EXPIRY + 'T18:29:59Z');
export const NSE_FILE = [
  ...SHARES,
  { segment: 'NSE_INDEX', name: 'Nifty 50', exchange: 'NSE', instrument_type: 'INDEX', instrument_key: 'NSE_INDEX|Nifty 50', trading_symbol: 'NIFTY' },
  { segment: 'NSE_FO', name: 'NIFTY', instrument_type: 'FUT', underlying_type: 'INDEX', underlying_key: 'NSE_INDEX|Nifty 50', instrument_key: 'NSE_FO|1', expiry, lot_size: 50, trading_symbol: 'NIFTY FUT 29 DEC 26' },
  { segment: 'NSE_FO', name: 'AAA', instrument_type: 'FUT', underlying_type: 'EQUITY', underlying_key: SHARES[0].instrument_key, instrument_key: 'NSE_FO|2', expiry, lot_size: 100, trading_symbol: 'AAA FUT 29 DEC 26' },
  ...[900, 1000, 1100].flatMap((strike, index) => ['CE', 'PE'].map((type, side) => ({
    segment: 'NSE_FO', name: 'NIFTY', instrument_type: type, underlying_type: 'INDEX', underlying_key: 'NSE_INDEX|Nifty 50', instrument_key: `NSE_FO|${10 + index * 2 + side}`, expiry, strike_price: strike, lot_size: 50, trading_symbol: `NIFTY ${strike} ${type} 29 DEC 26`,
  }))),
  // A bond is known, but it is no share.
  { segment: 'NSE_EQ', name: 'SOME BOND', isin: 'INE000X07011', instrument_type: 'N1', instrument_key: 'NSE_EQ|INE000X07011', trading_symbol: 'BOND' },
];

const day = (date, count) => new Date(Date.parse(date + 'T00:00:00Z') - count * 86_400_000).toISOString().slice(0, 10);
const isWeekday = date => ![0, 6].includes(new Date(date + 'T00:00:00Z').getUTCDay());
/** A gentle climb from 100, one bar each weekday. `split` halves everything before today, as a real split would. */
export function madeUpDays(from, to, { listed = '2025-06-02', factor = 1 } = {}) {
  const rows = [];
  for (let date = to; date >= from && date >= listed; date = day(date, 1)) {
    if (!isWeekday(date)) continue;
    const c = Math.round((100 + (Date.parse(date) - Date.parse(listed)) / 86_400_000 / 10) * 100 * factor) / 100;
    rows.push([date + 'T00:00:00+05:30', c - 1, c + 2, c - 2, c, 1000, 0]);
  }
  return rows;
}

/** Stand-ins for every address the server may call. `calls` lists what was asked. */
export function fakeServices({ token = '', historyTo = '2026-12-21', today = TUESDAY } = {}) {
  const calls = [];
  const state = { factor: 1, quotes: new Map(), fail: null, historyTo, today, nav: 50 };
  const json = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json', ...headers } });
  const fetchImpl = async (url, options = {}) => {
    const { hostname, pathname, searchParams } = new URL(url);
    calls.push({ url: String(url), auth: options.headers?.Authorization ?? null, body: options.body ?? null });
    if (state.fail) { const reply = state.fail(new URL(url)); if (reply) return reply; }
    if (hostname === 'assets.upstox.com') {
      const rows = pathname.endsWith('/NSE.json.gz') ? state.symbols ?? NSE_FILE : [];
      return new Response(zlib.gzipSync(JSON.stringify(rows)));
    }
    if (hostname === 'api.upstox.com') {
      const history = /^\/v3\/historical-candle\/([^/]+)\/(days|minutes)\/(\d+)\/([\d-]+)\/([\d-]+)$/.exec(pathname);
      if (history) {
        const [, , unit, , to, from] = history, end = to < state.historyTo ? to : state.historyTo;
        if (unit === 'days') return json({ status: 'success', data: { candles: from > end ? [] : madeUpDays(from, end, { factor: state.factor }) } });
        return json({ status: 'success', data: { candles: from > end ? [] : [[end + 'T09:16:00+05:30', 101, 103, 100, 102, 20, 0], [end + 'T09:15:00+05:30', 100, 102, 99, 101, 10, 0]] } });
      }
      const intraday = /^\/v3\/historical-candle\/intraday\/([^/]+)\/(days|minutes)\/(\d+)$/.exec(pathname);
      if (intraday) return json({ status: 'success', data: { candles: state.overnight ? [] : intraday[2] === 'days' ? [[state.today + 'T00:00:00+05:30', 150, 160, 149, 155, 2000, 0]] : [[state.today + 'T15:39:00+05:30', 154, 156, 153, 155, 30, 0], [state.today + 'T09:15:00+05:30', 150, 151, 149, 150, 40, 0]] } });
      if (options.headers?.Authorization !== 'Bearer ' + token) return json({ status: 'error', errors: [{ errorCode: 'UDAPI100050', message: 'Invalid token used to access API' }] }, 401);
      if (pathname === '/v2/market/status/NSE') return json({ status: 'success', data: { exchange: 'NSE', status: 'NORMAL_CLOSE' } });
      if (pathname === '/v3/market-quote/quotes') {
        return json({ status: 'success', data: Object.fromEntries(searchParams.get('instrument_key').split(',').filter(key => state.quotes.has(key)).map(key => [key, { instrument_token: key, ...state.quotes.get(key) }])) });
      }
      if (pathname === '/v2/option/chain') {
        const option = (key, ltp, oi, before) => ({ instrument_key: key, market_data: { ltp, close_price: ltp, volume: 10, oi, prev_oi: before, bid_price: ltp - 1, ask_price: ltp + 1 }, option_greeks: { iv: 12, delta: 0.5, theta: -1, gamma: 0.001, vega: 2, pop: 40 } });
        return json({ status: 'success', data: [[900, 10, 40], [1000, 30, 30], [1100, 60, 5]].map(([strike, call, put]) => ({ strike_price: strike, underlying_spot_price: 1010, call_options: option('c' + strike, 1100 - strike + 20, call, 5), put_options: option('p' + strike, strike - 880, put, 5) })) });
      }
      return json({ status: 'success', data: [] });
    }
    if (hostname === 'api.mfapi.in') {
      if (pathname === '/mf/latest') return json(Array.from({ length: 5_200 }, (_, index) => ({ schemeCode: index + 1, schemeName: `Made-up Fund ${index + 1}`, fundHouse: 'Example Mutual Fund', schemeCategory: 'Equity Scheme - Flexi Cap Fund', isinGrowth: null, nav: String(state.nav), date: '21-12-2026' })));
      const code = Number(pathname.split('/')[2]);
      return json({ meta: { scheme_code: code, scheme_name: `Made-up Fund ${code}`, fund_house: 'Example Mutual Fund', scheme_category: 'Equity', isin_growth: null }, data: [{ date: '21-12-2026', nav: '50.0' }, { date: '18-12-2026', nav: '49.0' }], status: 'SUCCESS' });
    }
    if (hostname === 'mcp.nseindia.in') {
      const message = JSON.parse(options.body);
      if (message.method === 'initialize') return json({ jsonrpc: '2.0', id: 1, result: {} }, 200, { 'Mcp-Session-Id': 'made-up' });
      if (message.method !== 'tools/call') return new Response('', { status: 202 });
      const { name, arguments: input } = message.params;
      const reply = {
        cm_get_equity_stocks: () => ({ stocks: SHARES.filter(row => row.trading_symbol.startsWith(input.symbolFilter)).map(row => ({ symbol: row.trading_symbol, lastTradedPrice: 160, preClosePrice: 155, openPrice: 156, highPrice: 161, lowPrice: 154, volume: 5000, value: 0.08, latestTimestamp: `${state.today} 11:00:00` })) }),
        cm_get_live_indices: () => ({ indices: { broad: [{ indexName: 'NIFTY 50', last: 1010, previousClose: 1000, open: 1001, high: 1012, low: 999, timeVal: '22-Dec-2026 11:00' }] } }),
        get_index_snapshot: () => ({ date: input.date ?? state.today, indices: [{ indexName: 'Nifty 50', date: input.date ?? state.today, close: 1010, pe: 20, pb: 3, divYield: 1 }] }),
        get_market_breadth: () => ({ date: input.date ?? state.today, advances: 3, declines: 1, unchanged: 0 }),
      }[name]?.() ?? { error: 'nothing here' };
      return json({ jsonrpc: '2.0', id: 2, result: { content: [{ type: 'text', text: JSON.stringify(reply) }] } });
    }
    throw new Error('A test tried to reach ' + hostname);
  };
  return { fetchImpl, calls, state };
}
/** A stand-in for the Upstox stream. */
export function fakeSocket() {
  const sockets = [];
  class Socket {
    constructor(address) { this.address = address; this.readyState = 0; this.sent = []; sockets.push(this); }
    open() { this.readyState = 1; this.onopen?.(); }
    send(bytes) { this.sent.push(JSON.parse(bytes.toString())); }
    receive(bytes) { this.onmessage?.({ data: bytes }); }
    close() { this.readyState = 3; this.onclose?.(); }
  }
  return { Socket, sockets };
}
/** Prices from the outside world stay out of these tests. */
export const quietWorld = () => ({ start() {}, stop() {}, read: () => null, value: () => null, refresh() {}, loadLongHistory: async () => '0' });
