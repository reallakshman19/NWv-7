import {
  isAllowedMarketSourceUrl,
  mayPerformSourceAction,
  NSE_DASHBOARD_SOURCE_ID,
} from '../src/market/registry/sourceRegistry.js';
import {NSE_DASHBOARD_INDICES} from '../src/market/features/indices/nseDashboardIndices.js';
import {canonicalInstrumentKey} from '../src/market/contracts/instrumentIdentity.js';
import {MAX_WATCHLIST_LIMIT} from '../src/market/features/equity/equityModel.js';
import {NSE_DASHBOARD_PATH} from '../src/market/services/nseDashboardClient.js';

const CASH = 'https://mcp.nseindia.in/cmmkt/mcp';
const BHAVCOPY = 'https://mcp.nseindia.in/bhavcopy/cm/mcp';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/;

function indiaDate(time) {
  return new Date(time + 330 * 60_000).toISOString().slice(0, 10);
}

function reportDate(value, now) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const check = new Date(value);
  return Number.isFinite(check.getTime()) && check.toISOString().startsWith(value) && value <= indiaDate(now) ? value : null;
}

function sourceTime(date, clock, now) {
  if (!reportDate(date, now) || !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(clock)) return null;
  const time = Date.parse(`${date}T${clock}+05:30`);
  return Number.isFinite(time) && time <= now ? new Date(time).toISOString() : null;
}

function cashIndexTime(value, now) {
  const match = /^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}:\d{2}:\d{2})$/.exec(value ?? '');
  if (!match) return null;
  const month = MONTHS.findIndex(item => item.toLowerCase() === match[2].toLowerCase()) + 1;
  if (!month) return null;
  return sourceTime(`${match[3]}-${String(month).padStart(2, '0')}-${match[1]}`, match[4], now);
}

function cashStockTime(value, now) {
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(value ?? '');
  return match ? sourceTime(match[1], match[2], now) : null;
}

function decimal(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !/^[+-]?\d+(?:\.\d+)?$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function positive(value) {
  const number = decimal(value);
  return number > 0 ? number : null;
}

function exactIndex(rows, name) {
  if (!Array.isArray(rows)) return null;
  const matches = rows.filter(row => typeof row?.indexName === 'string' && row.indexName.toUpperCase() === name);
  return matches.length === 1 ? matches[0] : null;
}

function nseSession(endpoint, signal, fetcher) {
  if (!isAllowedMarketSourceUrl(NSE_DASHBOARD_SOURCE_ID, endpoint)) throw new Error('Invalid NSE endpoint');
  const headers = {
    Accept: 'application/json, text/event-stream',
    'Content-Type': 'application/json',
  };
  async function send(message) {
    const response = await fetcher(endpoint, {
      method: 'POST', headers, signal, redirect: 'error', cache: 'no-store',
      body: JSON.stringify({jsonrpc:'2.0', ...message}),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('NSE request failed');
    }
    return response;
  }
  async function readResponse(response, id) {
    const body = await response.text();
    const contentType = response.headers.get('content-type') ?? '';
    const messages = contentType.includes('text/event-stream')
      ? body.split(/\r?\n\r?\n/).flatMap(event => {
          const data = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
          return data ? [JSON.parse(data)] : [];
        })
      : [JSON.parse(body)];
    const answer = messages.find(message => message?.id === id);
    if (!answer?.result || answer.result.isError) throw new Error('NSE returned no usable result');
    return answer.result;
  }
  async function initialize() {
    const initial = await send({id:1, method:'initialize', params:{
      protocolVersion:'2025-06-18', capabilities:{}, clientInfo:{name:'Market_NEW Local', version:'1.0.0'},
    }});
    const {protocolVersion} = await readResponse(initial, 1);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(protocolVersion ?? '')) throw new Error('NSE did not negotiate a protocol');
    headers['MCP-Protocol-Version'] = protocolVersion;
    const session = initial.headers.get('MCP-Session-Id');
    if (session) headers['Mcp-Session-Id'] = session;
    const notification = await send({method:'notifications/initialized'});
    await notification.body?.cancel();
  }

  let initialized;
  let lastId = 1;
  return {
    async call(tool, args) {
      await (initialized ??= initialize());
      const id = ++lastId;
      const result = await readResponse(await send({id, method:'tools/call', params:{name:tool, arguments:args}}), id);
      if (result.structuredContent) return result.structuredContent;
      const parts = result.content?.filter(part => part.type === 'text');
      if (parts?.length !== 1) throw new Error('Unrecognized NSE response');
      return JSON.parse(parts[0].text);
    },
    async close() {
      if (!headers['Mcp-Session-Id'] || signal.aborted) return;
      // Session termination is optional in MCP. Do not retry a server that disallows it.
      const ended = await fetcher(endpoint, {method:'DELETE', headers, signal, redirect:'error', cache:'no-store'}).catch(() => null);
      await ended?.body?.cancel();
    },
  };
}

function closingRow(report, id, name, now) {
  const row = exactIndex(report?.indices, name);
  const date = reportDate(report?.date, now);
  const value = positive(row?.close);
  if (!date || row?.date !== date || value === null) return null;
  return {id, name, value, changePercent:decimal(row.pctChange), asOf:null, date, kind:'close',
    open:positive(row.open), high:positive(row.high), low:positive(row.low), source:'NSE · Final index report'};
}

async function readBenchmarks(call, now) {
  const groups = ['derivatives', 'broad'];
  const cashByGroup = new Map(await Promise.all(groups.map(async group => [
    group, await call(CASH, 'cm_get_live_indices', {group, nameFilter:''}).catch(() => null),
  ])));
  const recent = new Map();
  for (const {id, name, group, cashName = name} of NSE_DASHBOARD_INDICES) {
    const cash = cashByGroup.get(group);
    const asOf = cashIndexTime(cash?.nseTimestamp, now);
    const row = exactIndex(cash?.indices?.[group], cashName);
    const value = positive(row?.last);
    if (asOf && value !== null) {
      recent.set(id, {id, name, value, changePercent:decimal(row.percChange), asOf, date:indiaDate(Date.parse(asOf)),
        kind:'delayed', open:positive(row.open), high:positive(row.high), low:positive(row.low),
        previousClose:positive(row.previousClose), source:'NSE · Cash Market'});
    }
  }
  await Promise.all(NSE_DASHBOARD_INDICES.filter(({id}) => !recent.has(id)).map(async ({id, name}) => {
    const report = await call(BHAVCOPY, 'get_index_snapshot', {date:'today', filter:name}).catch(() => null);
    const close = closingRow(report, id, name, now);
    if (close) recent.set(id, close);
  }));
  if (!recent.size) throw new Error('No dated NSE benchmarks available');
  return {rows:NSE_DASHBOARD_INDICES.flatMap(({id}) => recent.has(id) ? [recent.get(id)] : []),
    hasSourceWarning:groups.some(group => Boolean(cashByGroup.get(group)?.warning))};
}

function isNseSymbol(symbol) {
  return typeof symbol === 'string' && canonicalInstrumentKey('NSE', symbol) === `NSE:${symbol}`;
}

async function readStock(call, symbol, now) {
  const {stock} = await call(CASH, 'cm_get_stock_quote', {symbol});
  const asOf = cashStockTime(stock?.latestTimestamp, now);
  const value = positive(stock?.lastTradedPrice);
  if (stock?.symbol !== symbol || stock?.type !== 'CM' || stock?.series !== 'EQ' || !asOf || value === null) return null;
  return {id:`NSE:${symbol}`, name:symbol, value, changePercent:decimal(stock.perChange),
    asOf, date:indiaDate(Date.parse(asOf)), kind:'delayed'};
}

async function readWatchlist(call, symbols, now) {
  const rows = [];
  // NSE's live quote operation takes one exact symbol. Bound concurrency and
  // request only the owner's saved symbols, with no exchange-wide download.
  for (let start = 0; start < symbols.length; start += 3) {
    const batch = await Promise.allSettled(symbols.slice(start, start + 3).map(symbol => readStock(call, symbol, now)));
    for (const result of batch) if (result.status === 'fulfilled' && result.value) rows.push(result.value);
  }
  return rows;
}

function readMoverRows(rows) {
  if (!Array.isArray(rows)) return null;
  const seen = new Set();
  const movers = [];
  for (const row of rows) {
    const symbol = row?.symbol;
    const value = positive(row?.lastPrice);
    const changePercent = decimal(row?.percChange);
    if (!isNseSymbol(symbol) || seen.has(symbol) || value === null || changePercent === null) continue;
    seen.add(symbol);
    movers.push({symbol, value, changePercent});
  }
  return rows.length && !movers.length ? null : movers;
}

async function readMarketActivity(call, now) {
  const wrap = await call(CASH, 'cm_get_market_wrap', {});
  const asOf = cashIndexTime(wrap?.nseTimestamp, now);
  if (!asOf) return {breadth:null, movers:null, hasSourceWarning:Boolean(wrap?.warning)};
  const date = indiaDate(Date.parse(asOf));
  const missing = Array.isArray(wrap.notAvailable) ? wrap.notAvailable.filter(item => typeof item === 'string') : [];
  const {stocks, niftyMovers} = wrap;

  let breadth = null;
  if (stocks?.segment === 'mainboard' && stocks.series?.length === 1 && stocks.series[0] === 'EQ' &&
      !missing.some(item => /^(?:stocks|breadth)\b/i.test(item))) {
    const {advanced, declined, unchanged, count} = stocks;
    if ([advanced, declined, unchanged, count].every(number => Number.isSafeInteger(number) && number >= 0) &&
        count > 0 && advanced + declined + unchanged === count) {
      breadth = {advanced, declined, unchanged, count, asOf, date};
    }
  }

  let movers = null;
  if (typeof niftyMovers?.index === 'string' && niftyMovers.index.toUpperCase() === 'NIFTY 50' &&
      !missing.some(item => /^(?:nifty\s?movers|movers)\b/i.test(item))) {
    const gainers = readMoverRows(niftyMovers.gainers);
    const losers = readMoverRows(niftyMovers.losers);
    if (gainers || losers) movers = {gainers, losers, asOf, date};
  }
  return {breadth, movers, hasSourceWarning:Boolean(wrap.warning)};
}

async function readMarketDashboard(call, symbols, now) {
  const [indices, stocks, activity] = await Promise.all([
    readBenchmarks(call, now).catch(() => ({rows:[]})),
    readWatchlist(call, symbols, now),
    readMarketActivity(call, now).catch(() => ({breadth:null, movers:null})),
  ]);
  if (!indices.rows.length && !stocks.length && !activity.breadth && !activity.movers) {
    throw new Error('No dated NSE dashboard data available');
  }
  return {rows:indices.rows, stocks, breadth:activity.breadth, movers:activity.movers,
    hasSourceWarning:Boolean(indices.hasSourceWarning || activity.hasSourceWarning)};
}

export async function lookupNseDashboard(query, {fetcher = fetch, now = Date.now(), signal} = {}) {
  if (!mayPerformSourceAction(NSE_DASHBOARD_SOURCE_ID, 'LOCAL_DISPLAY')) throw new Error('NSE dashboard is disabled');
  const timeout = AbortSignal.timeout(20_000);
  const requestSignal = signal ? AbortSignal.any([timeout, signal]) : timeout;
  const sessions = new Map();
  const call = (endpoint, tool, args) => {
    if (!sessions.has(endpoint)) sessions.set(endpoint, nseSession(endpoint, requestSignal, fetcher));
    return sessions.get(endpoint).call(tool, args);
  };
  try {
    if (query?.kind === 'indices') return await readBenchmarks(call, now);
    if (query?.kind === 'market' && Array.isArray(query.symbols) && query.symbols.length <= MAX_WATCHLIST_LIMIT &&
        query.symbols.every(isNseSymbol)) {
      return await readMarketDashboard(call, [...new Set(query.symbols)], now);
    }
    if (query?.kind === 'stock' && isNseSymbol(query.symbol)) {
      const row = await readStock(call, query.symbol, now);
      return {rows:row ? [row] : []};
    }
    const benchmark = query?.kind === 'valuation' && NSE_DASHBOARD_INDICES.find(index => index.id === query.indexId && !index.volatility);
    if (benchmark) {
      const {name} = benchmark;
      const report = await call(BHAVCOPY, 'get_index_snapshot', {date:'today', filter:name});
      const date = reportDate(report?.date, now);
      const row = exactIndex(report?.indices, name);
      if (!date || row?.date !== date) return {rows:[]};
      return {rows:[], valuation:{date, pe:decimal(row.pe), pb:decimal(row.pb), dividendYield:decimal(row.divYield)}};
    }
    throw new TypeError('Unsupported NSE lookup');
  } finally {
    await Promise.allSettled([...sessions.values()].map(session => session.close()));
  }
}

export function createNseDashboardHandler({browserOrigin, lookup = lookupNseDashboard} = {}) {
  let busy = false;
  return async (req, res, next) => {
    if (req.url !== NSE_DASHBOARD_PATH) {
      if (next) return next();
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const reply = (status, body) => {
      if (res.destroyed) return;
      res.statusCode = status;
      res.end(JSON.stringify(body));
    };
    const host = req.headers.host ?? '';
    const origin = req.headers.origin;
    const webClient = Boolean(browserOrigin) && origin === browserOrigin;
    if (!LOOPBACK.has(req.socket.remoteAddress) || !LOCAL_HOST.test(host) || (!webClient && origin !== `http://${host}`)) {
      return reply(403, {error:'NSE lookup is available in the local app'});
    }
    if (webClient) {
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Origin', browserOrigin);
      if (req.method === 'OPTIONS' && req.headers['access-control-request-method'] === 'POST') {
        res.setHeader('Access-Control-Allow-Methods', 'POST');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.statusCode = 204;
        return res.end();
      }
    }
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') {
      return reply(405, {error:'Unsupported request'});
    }
    if (busy) return reply(429, {error:'An NSE refresh is already running'});
    let query;
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 512) return reply(413, {error:'Request too large'});
      }
      query = JSON.parse(body);
    } catch {
      return reply(400, {error:'Invalid NSE lookup'});
    }
    if (busy) return reply(429, {error:'An NSE refresh is already running'});
    busy = true;
    const controller = new AbortController();
    const abort = () => controller.abort();
    res.on('close', abort);
    try {
      reply(200, await lookup(query, {signal:controller.signal}));
    } catch (error) {
      const invalid = error instanceof TypeError && error.message === 'Unsupported NSE lookup';
      reply(invalid ? 400 : 502, {error:invalid ? 'Invalid NSE lookup' : 'NSE data could not be refreshed'});
    } finally {
      busy = false;
      res.off('close', abort);
    }
  };
}

function installLocalNseDashboard(server) {
  server.middlewares.use(createNseDashboardHandler());
}

export function localNseDashboardPlugin() {
  return {name:'market-nse-local-dashboard', configureServer:installLocalNseDashboard, configurePreviewServer:installLocalNseDashboard};
}
