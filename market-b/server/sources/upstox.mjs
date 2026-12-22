/** Upstox, read-only. Prices and price history, options, companies, IPOs, flows, news, holidays. */
import { createLimiter, UPSTOX_WINDOWS } from '../limiter.mjs';
import { request, SourceError, toJson, unzipJson } from '../net.mjs';
import { dayNumber } from '../clock.mjs';

const BASE = 'https://api.upstox.com';
const FILES = 'https://assets.upstox.com/market-quote/instruments/exchange/';
export const EXCHANGE_FILES = Object.freeze({ NSE: 'NSE', BSE: 'BSE', MCX: 'MCX', GLOBAL: 'global' });
const QUOTE_BATCH = 500;
const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const encodeKey = encodeURIComponent;

/** Upstox sends [time, open, high, low, close, volume, open interest], newest first. */
export const dayRows = candles => candles.map(([time, o, h, l, c, v, oi]) => [dayNumber(time.slice(0, 10)), o, h, l, c, v ?? 0, oi ?? 0])
  .filter(row => row[4] > 0).sort((a, b) => a[0] - b[0]);
export const minuteRows = candles => candles.map(([time, o, h, l, c, v, oi]) => [Math.floor(Date.parse(time) / 60_000), o, h, l, c, v ?? 0, oi ?? 0])
  .filter(row => row[4] > 0).sort((a, b) => a[0] - b[0]);

const orders = rows => (rows ?? []).filter(row => row.price > 0).map(row => [row.price, row.quantity]);
export function quoteOf(raw) {
  const ltp = finite(raw.last_price);
  if (!(ltp > 0)) return null;
  const change = finite(raw.net_change);
  const previous = finite(raw.prev_close_price) || (change !== null ? ltp - change : null);
  return {
    key: raw.instrument_token, ltp, prev: previous || null, o: finite(raw.ohlc?.open), h: finite(raw.ohlc?.high), l: finite(raw.ohlc?.low),
    // An index has no trades of its own. Upstox sends zeros for those figures.
    v: finite(raw.volume), atp: finite(raw.average_price) || null, oi: finite(raw.oi), oiPrev: finite(raw.previous_oi),
    low: finite(raw.lower_circuit_limit) || null, high: finite(raw.upper_circuit_limit) || null, yh: finite(raw.year_high), yl: finite(raw.year_low),
    tbq: finite(raw.total_buy_quantity), tsq: finite(raw.total_sell_quantity),
    t: Number(raw.last_trade_time) || Date.parse(raw.timestamp) || null,
    depth: raw.depth ? { buy: orders(raw.depth.buy), sell: orders(raw.depth.sell) } : null,
  };
}

const side = (raw = {}) => ({
  key: raw.instrument_key ?? null, ltp: finite(raw.market_data?.ltp), prev: finite(raw.market_data?.close_price), v: finite(raw.market_data?.volume),
  oi: finite(raw.market_data?.oi), oiPrev: finite(raw.market_data?.prev_oi), bid: finite(raw.market_data?.bid_price), ask: finite(raw.market_data?.ask_price),
  iv: finite(raw.option_greeks?.iv), delta: finite(raw.option_greeks?.delta), theta: finite(raw.option_greeks?.theta),
  gamma: finite(raw.option_greeks?.gamma), vega: finite(raw.option_greeks?.vega), pop: finite(raw.option_greeks?.pop),
});
export const chainOf = rows => ({
  spot: finite(rows[0]?.underlying_spot_price),
  strikes: rows.map(row => ({ strike: row.strike_price, call: side(row.call_options), put: side(row.put_options) })).sort((a, b) => a.strike - b.strike),
});

export function createUpstox({ tokens, fetchImpl = fetch, health, now = Date.now, wait, haste }) {
  // Limits apply to each kind of call separately.
  const groups = new Map();
  const limiter = group => { if (!groups.has(group)) groups.set(group, createLimiter(UPSTOX_WINDOWS, { now, wait, haste })); return groups.get(group); };

  async function call(group, path, { params = {}, background = false, open = false, timeoutMs } = {}) {
    const token = tokens.read();
    if (!token && !open) throw new SourceError('Add your Upstox token in Data > Settings', { code: 'token' });
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) for (const item of [value].flat()) if (item !== undefined && item !== null && item !== '') query.append(name, item);
    const url = BASE + path + (query.size ? '?' + query : '');
    const headers = { Accept: 'application/json', ...(token && !open ? { Authorization: 'Bearer ' + token } : {}) };
    for (let attempt = 0; ; attempt += 1) {
      await limiter(group).take(background);
      let reply;
      try { reply = await request(url, { headers, fetchImpl, timeoutMs }); }
      catch (error) { health.failed('upstox', error); throw error; }
      if (reply.status === 429) {
        limiter(group).pause(Math.min(60_000, 5_000 * 2 ** attempt));
        if (attempt < 3) continue;
      }
      if (reply.status === 401 && !open) {
        tokens.markRefused();
        const error = new SourceError('Upstox refused the token. Add a new one in Data > Settings', { status: 401, code: 'token' });
        health.failed('upstox', error); throw error;
      }
      if (reply.status !== 200) {
        let detail = '';
        try { const first = toJson(reply.bytes).errors?.[0]; detail = first?.message ?? ''; } catch { /* the status says enough */ }
        const error = new SourceError(tokens.hide(`Upstox answered ${reply.status}${detail ? ': ' + detail.slice(0, 160) : ''}`), { status: reply.status });
        // A wrong symbol or an empty day is that request's problem, not the source's.
        if (reply.status >= 500 || reply.status === 429) health.failed('upstox', error); else health.ok('upstox');
        throw error;
      }
      health.ok('upstox');
      return toJson(reply.bytes);
    }
  }
  const data = async (...args) => (await call(...args)).data;

  return {
    async instruments(exchange) {
      const reply = await request(FILES + EXCHANGE_FILES[exchange] + '.json.gz', { fetchImpl, timeoutMs: 90_000, maxBytes: 60 * 1024 * 1024 });
      if (reply.status !== 200) throw new SourceError('The symbol list answered ' + reply.status, { status: reply.status });
      const rows = await unzipJson(reply.bytes);
      if (!Array.isArray(rows)) throw new SourceError('The symbol list could not be read');
      return rows;
    },
    /** Price history needs no token. Prices are already adjusted for splits and bonus issues. */
    days: async (key, from, to, background = true) => dayRows((await data('history', `/v3/historical-candle/${encodeKey(key)}/days/1/${to}/${from}`, { open: true, background })).candles),
    minutes: async (key, from, to, size = 1, background = false) => minuteRows((await data('history', `/v3/historical-candle/${encodeKey(key)}/minutes/${size}/${to}/${from}`, { open: true, background })).candles),
    todayMinutes: async (key, size = 1, background = false) => minuteRows((await data('intraday', `/v3/historical-candle/intraday/${encodeKey(key)}/minutes/${size}`, { open: true, background })).candles),
    today: async (key, background = false) => dayRows((await data('intraday', `/v3/historical-candle/intraday/${encodeKey(key)}/days/1`, { open: true, background })).candles)[0] ?? null,

    async quotes(keys, background = false) {
      const batches = [];
      for (let at = 0; at < keys.length; at += QUOTE_BATCH) batches.push(keys.slice(at, at + QUOTE_BATCH));
      const replies = await Promise.all(batches.map(batch => data('quotes', '/v3/market-quote/quotes', { params: { instrument_key: batch.join(',') }, background, timeoutMs: 30_000 })));
      return replies.flatMap(reply => Object.values(reply ?? {}).map(quoteOf).filter(Boolean));
    },
    chain: async (key, expiry, background = false) => chainOf(await data('option', '/v2/option/chain', { params: { instrument_key: key, expiry_date: expiry }, background }) ?? []),
    async putCallDay(key, expiry, date) {
      const reply = await data('option', '/v2/market/pcr', { params: { instrument_key: key, expiry, date, bucket_interval: 15 }, background: true });
      return (reply?.insights ?? []).map(row => ({ time: row.time, pcr: finite(row.pcr), spot: finite(row.spot_price) })).filter(row => row.pcr !== null);
    },
    /** Foreign (fii) or Indian (dii) institutions, in Rs crore a day. */
    async flows(who, kind) {
      const reply = await data('info', '/v2/market/' + who, { params: { data_type: kind, interval: '1D' }, background: true });
      return (reply?.[kind] ?? []).map(row => ({ t: row.time_stamp, buy: finite(row.buy_amount), sell: finite(row.sell_amount), raw: row }));
    },
    company: (isin, part, params = {}, background = false) => data('company', `/v2/fundamentals/${isin}/${part}`, { params, background }),
    async ipos(status) {
      const rows = [];
      for (let page = 1; page <= 5; page += 1) {
        const reply = await call('info', '/v2/ipos', { params: { status, page_number: page, records: 30 }, background: true });
        rows.push(...(reply.data ?? []));
        if (page >= (reply.meta_data?.page?.total_pages ?? 1)) break;
      }
      return rows;
    },
    ipo: id => data('info', '/v2/ipos/' + encodeURIComponent(id), { background: true }),
    news: async keys => Object.entries(await data('info', '/v2/news', { params: { category: 'instrument_keys', instrument_keys: keys.join(','), page_size: 50 }, background: true }) ?? {}),
    holidays: async () => data('info', '/v2/market/holidays', { background: true }),
    feedAddress: async () => (await data('feed', '/v3/feed/market-data-feed/authorize')).authorized_redirect_uri,
    /** The smallest call that needs a working token. */
    test: () => data('info', '/v2/market/status/NSE'),
    limits: () => Object.fromEntries([...groups].map(([name, item]) => [name, { used: item.used(), waiting: item.waiting() }])),
  };
}
