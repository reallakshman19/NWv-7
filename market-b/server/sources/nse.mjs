/** NSE's own data service: index P/E, breadth, end-of-day index figures. One to three minutes late, for research only. */
import { request, SourceError, toJson } from '../net.mjs';
import { createLimiter } from '../limiter.mjs';

const CASH = 'https://mcp.nseindia.in/cmmkt/mcp';
const DAILY = 'https://mcp.nseindia.in/bhavcopy/cm/mcp';
const BASE_HEADERS = { Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' };

function messageOf(bytes) {
  const text = bytes.toString('utf8');
  if (!/^(?:event|data|id|:)/m.test(text.slice(0, 40))) return toJson(bytes);
  for (const line of text.split('\n')) if (line.startsWith('data:')) { const message = JSON.parse(line.slice(5)); if (message.result || message.error) return message; }
  throw new SourceError('The reply could not be read');
}

export function createNse({ fetchImpl = fetch, health, now = Date.now, wait, haste }) {
  const limiter = createLimiter([[1_000, 2], [60_000, 40]], { now, wait, haste });
  const sessions = new Map();
  async function send(endpoint, message, session) {
    await limiter.take(true);
    const reply = await request(endpoint, {
      method: 'POST', headers: { ...BASE_HEADERS, ...(session ? { 'Mcp-Session-Id': session } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', ...message }), fetchImpl, timeoutMs: 30_000,
    });
    if (reply.status >= 400) throw new SourceError('NSE answered ' + reply.status, { status: reply.status });
    return reply;
  }
  async function start(endpoint) {
    const reply = await send(endpoint, { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'local-client', version: '1.0' } } });
    messageOf(reply.bytes);
    const session = reply.headers.get('mcp-session-id');
    await send(endpoint, { method: 'notifications/initialized' }, session);
    sessions.set(endpoint, { session });
    return session;
  }
  async function tool(endpoint, name, args = {}) {
    try {
      for (let attempt = 0; ; attempt += 1) {
        const session = sessions.has(endpoint) ? sessions.get(endpoint).session : await start(endpoint);
        try {
          const { result, error } = messageOf((await send(endpoint, { id: 2, method: 'tools/call', params: { name, arguments: args } }, session)).bytes);
          if (error || result.isError) throw new SourceError('NSE could not answer ' + name);
          const value = JSON.parse(result.content[0].text);
          if (value.error) throw new SourceError('NSE: ' + String(value.error).slice(0, 160), { code: 'empty' });
          health.ok('nse');
          return value;
        } catch (error) {
          // Sessions run out. Start one new one, then give up.
          if (attempt || ![400, 404].includes(error.status)) throw error;
          sessions.delete(endpoint);
        }
      }
    } catch (error) { if (error.code !== 'empty') health.failed('nse', error); throw error; }
  }
  return {
    breadth: date => tool(DAILY, 'get_market_breadth', date ? { date } : {}),
    indexDay: date => tool(DAILY, 'get_index_snapshot', date ? { date } : {}),
    /** Up to 12 months a call. NSE keeps about two years here. */
    indexHistory: (indexName, endDate) => tool(DAILY, 'get_index_history', { indexName, months: 12, ...(endDate ? { endDate } : {}) }),
    /** Every index: one flat list, whatever group NSE puts it in. */
    async liveIndices() {
      const reply = await tool(CASH, 'cm_get_live_indices', {});
      const groups = Array.isArray(reply.indices) ? [reply.indices] : Object.values(reply.indices ?? {});
      return { at: reply.nseTimestamp, rows: groups.flat().filter(row => row?.indexName) };
    },
    /** Every share on NSE. The service sends at most 500 at a time, so this asks letter by letter and hands over each letter as it comes. `wanted` symbols go first. */
    async board(take, wanted = []) {
      for (const start of new Set([...wanted.map(symbol => symbol[0]), ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'])) {
        const reply = await tool(CASH, 'cm_get_equity_stocks', { limit: 500, symbolFilter: start });
        take((reply.stocks ?? []).filter(row => row.symbol?.startsWith(start)));
      }
    },
    actions: (symbol, fromDate, toDate) => tool(DAILY, 'get_corporate_actions', { symbol, fromDate, toDate }),
  };
}
