/**
 * The latest price of everything, in memory, and the Upstox stream that feeds it.
 *
 * Keys are Upstox instrument keys. Currency pairs, metals, coins, funds and put-call ratios get keys
 * of their own (FX|OMR/INR, METAL|XAU, COIN|BTC, FUND|122639, PCR|NIFTY), so lists, charts and
 * alerts treat them all alike.
 */
import { decode, encode, FEED_RESPONSE, SEGMENT_STATUS } from './proto.mjs';

export const FLUSH_MS = 250;
const SILENT_MS = 45_000, SILENT_EVENING_MS = 5 * 60_000, WATCH_MS = 10_000;
const MAX_FULL = 1_500, MAX_PRICE_ONLY = 2_000;
const RETRY_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];
export const isListed = key => /^(?:NSE|BSE|MCX|NCD|BCD|GLOBAL)_[A-Z]+\|/.test(key);

const defined = value => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined && item !== null));
const levels = rows => ({
  buy: rows.map(row => [row.bidP ?? 0, row.bidQ ?? 0]).filter(([price]) => price > 0),
  sell: rows.map(row => [row.askP ?? 0, row.askQ ?? 0]).filter(([price]) => price > 0),
});

/** One instrument from a stream message, in the shape the rest of the program uses. */
export function readFeed(feed) {
  const full = feed.fullFeed?.marketFF, index = feed.fullFeed?.indexFF, light = feed.firstLevelWithGreeks;
  const body = full ?? index ?? light ?? feed;
  const price = body.ltpc ?? {};
  const bars = body.marketOHLC?.ohlc ?? [];
  const day = bars.find(bar => bar.interval === '1d'), minute = bars.find(bar => bar.interval === 'I1');
  const greeks = body.optionGreeks;
  const depth = full?.marketLevel?.bidAskQuote ?? (light?.firstDepth ? [light.firstDepth] : null);
  return {
    patch: defined({
      ltp: price.ltp, prev: price.cp || undefined, t: price.ltt, o: day?.open, h: day?.high, l: day?.low, v: body.vtt, atp: body.atp || undefined, oi: body.oi || undefined,
      iv: body.iv, tbq: body.tbq, tsq: body.tsq, iep: price.iep, depth: depth ? levels(depth) : undefined,
      ...(greeks ? { delta: greeks.delta ?? 0, theta: greeks.theta ?? 0, gamma: greeks.gamma ?? 0, vega: greeks.vega ?? 0 } : {}),
    }),
    minute: minute?.ts && minute.close > 0 ? [Math.floor(minute.ts / 60_000), minute.open, minute.high, minute.low, minute.close, minute.vol ?? 0, body.oi ?? 0] : null,
  };
}

export function createLive({ clock, store, upstox, tokens, health, log = () => {}, WebSocketImpl = globalThis.WebSocket, setTimer = setTimeout, clearTimer = clearTimeout, random = Math.random }) {
  const book = new Map(store.all('SELECT key,json FROM quotes').map(row => [row.key, JSON.parse(row.json)]));
  const screens = new Map();
  const kept = new Map();
  const listeners = new Set();
  let dirty = new Set();
  let flushTimer = null;

  // ---- prices ----
  function put(key, patch, from) {
    const before = book.get(key);
    // A slower source must not overwrite a newer price.
    if (before?.t && patch.t && patch.t < before.t && from !== 'stream') { const { ltp: _, t: __, depth: ___, ...rest } = patch; patch = rest; }
    const next = { ...before, ...patch, key, from: from ?? before?.from, seen: clock.now() };
    if (next.h !== undefined && next.ltp > next.h) next.h = next.ltp;
    if (next.l > 0 && next.ltp < next.l) next.l = next.ltp;
    book.set(key, next);
    dirty.add(key);
    if (flushTimer === null) flushTimer = setTimer(flush, FLUSH_MS);
  }
  function flush() {
    flushTimer = null;
    const keys = dirty; dirty = new Set();
    for (const screen of screens.values()) {
      const rows = [];
      for (const key of keys) if (screen.keys.has(key)) rows.push(book.get(key));
      if (rows.length) screen.send('prices', rows);
    }
    for (const listener of listeners) { try { listener(keys); } catch (error) { log('A price listener failed: ' + error.message); } }
  }

  // ---- stream ----
  const stream = { state: 'off', since: null, message: null, keys: 0, delay: null, segments: {}, auction: null };
  let socket = null, retries = 0, retryTimer = null, watchTimer = null, lastMessage = 0, connecting = false, stopped = false;
  let subscribed = new Map();
  let minutes = new Map();

  function wanted() {
    const result = new Map();
    const add = key => { if (isListed(key) && !result.has(key)) result.set(key, result.size < MAX_FULL ? 'full' : result.size < MAX_FULL + MAX_PRICE_ONLY ? 'ltpc' : null); };
    for (const screen of screens.values()) for (const key of screen.keys) add(key);
    for (const keys of kept.values()) for (const key of keys) add(key);
    for (const [key, mode] of result) if (!mode) result.delete(key);
    return result;
  }
  const say = (method, mode, instrumentKeys) => socket.send(Buffer.from(JSON.stringify({ guid: Math.floor(random() * 1e15).toString(36), method, data: { ...(mode ? { mode } : {}), instrumentKeys } })));
  function subscribe() {
    if (socket?.readyState !== 1) return;
    const target = wanted();
    const drop = [...subscribed.keys()].filter(key => !target.has(key));
    if (drop.length) say('unsub', null, drop);
    for (const mode of ['full', 'ltpc']) {
      const fresh = [...target].filter(([key, want]) => want === mode && !subscribed.has(key)).map(([key]) => key);
      const changed = [...target].filter(([key, want]) => want === mode && subscribed.has(key) && subscribed.get(key) !== mode).map(([key]) => key);
      if (fresh.length) say('sub', mode, fresh);
      if (changed.length) say('change_mode', mode, changed);
    }
    subscribed = target; stream.keys = target.size;
  }
  let subscribeTimer = null;
  const subscribeSoon = () => { if (subscribeTimer === null) subscribeTimer = setTimer(() => { subscribeTimer = null; subscribe(); connectIfNeeded(); }, 60); };

  function receive(bytes) {
    const message = decode(FEED_RESPONSE, bytes);
    lastMessage = clock.now();
    if (message.marketInfo) {
      stream.segments = Object.fromEntries(Object.entries(message.marketInfo.segmentStatus ?? {}).map(([name, status]) => [name, SEGMENT_STATUS[status] ?? String(status)]));
      stream.auction = message.marketInfo.casMarketStatus?.NSE_EQ?.status ?? null;
      announce();
    }
    if (message.currentTs) stream.delay = Math.max(0, lastMessage - message.currentTs);
    for (const [key, feed] of Object.entries(message.feeds ?? {})) {
      const { patch, minute } = readFeed(feed);
      if (patch.ltp > 0) put(key, patch, 'stream');
      if (minute) minutes.set(key + '|' + minute[0], [key, minute]);
    }
  }
  /** One-minute bars arrive with the stream. They are written in batches. */
  function saveMinutes() {
    const rows = [...minutes.values()]; minutes = new Map();
    const newest = Math.floor(clock.now() / 60_000);
    try { store.together(() => { for (const [key, row] of rows) store.putMinutes(key, [row]); }); }
    catch (error) {
      // They wait for the next try. An hour of bars is the most that is held back.
      minutes = new Map([...rows.map(([key, row]) => [key + '|' + row[0], [key, row]]), ...minutes].filter(([, [, row]]) => row[0] > newest - 60));
      log('One-minute bars were not kept: ' + error.message);
    }
    return { rows: rows.length, newest };
  }

  function setState(state, message = null) {
    if (stream.state !== state) stream.since = clock.now();
    stream.state = state; stream.message = message;
    announce();
  }
  const announce = () => { for (const screen of screens.values()) screen.send('status', status()); };
  function status() { return { stream: { ...stream }, session: clock.session(), token: tokens.status().state }; }

  async function connect() {
    if (connecting || stopped || socket) return;
    if (!tokens.read()) return setState('off', 'Add your Upstox token in Data > Settings');
    if (!clock.moving()) return setState('resting', 'The markets are closed');
    if (!wanted().size) return setState('resting', 'Nothing to follow yet');
    connecting = true;
    setState('connecting');
    try {
      const address = await upstox.feedAddress();
      if (new URL(address).protocol !== 'wss:' || !/(^|\.)upstox\.com$/.test(new URL(address).hostname)) throw new Error('Upstox sent an unexpected stream address');
      const next = new WebSocketImpl(address);
      next.binaryType = 'arraybuffer';
      socket = next; subscribed = new Map(); lastMessage = clock.now();
      next.onopen = () => { retries = 0; health.ok('upstox-stream'); setState('live'); subscribe(); };
      next.onmessage = event => {
        try { receive(Buffer.from(event.data)); }
        catch (error) { health.failed('upstox-stream', error); }
      };
      next.onclose = () => { if (socket === next) lost('The stream closed'); };
      next.onerror = () => { if (socket === next) { health.failed('upstox-stream', new Error('The stream failed')); lost('The stream failed'); } };
    } catch (error) {
      health.failed('upstox-stream', error);
      lost(error.message);
    } finally { connecting = false; }
  }
  function lost(message) {
    const old = socket; socket = null; subscribed = new Map(); stream.keys = 0;
    if (old) { old.onclose = old.onerror = old.onmessage = null; try { old.close(); } catch { /* already gone */ } }
    if (stopped) return setState('off');
    if (tokens.status().state !== 'ready') return setState('off', 'Upstox refused the token. Add a new one in Data > Settings');
    if (!clock.moving()) return setState('resting', 'The markets are closed');
    setState('reconnecting', message);
    const delay = RETRY_MS[Math.min(retries, RETRY_MS.length - 1)] * (0.8 + random() * 0.4);
    retries += 1;
    clearTimer(retryTimer);
    retryTimer = setTimer(() => { retryTimer = null; connect(); }, delay);
  }
  const connectIfNeeded = () => { if (!socket && !connecting && !retryTimer) connect(); };
  /** Every ten seconds: start at the open, stop after the close, and replace a stream that went quiet. */
  let watched = 0;
  function watch() {
    if (stopped) return;
    // While the PC sleeps nothing runs here. The stream it left behind is dead, even if it doesn't say so.
    const slept = watched && clock.now() - watched > 6 * WATCH_MS; watched = clock.now();
    if (socket && !clock.moving()) { const old = socket; socket = null; old.onclose = old.onerror = null; old.close(); setState('resting', 'The markets are closed'); }
    else if (socket && slept) { retries = 0; lost('The PC was asleep'); }
    else if (socket && clock.now() - lastMessage > (clock.session().phase === 'open' ? SILENT_MS : SILENT_EVENING_MS)) lost('No prices for a while');
    else connectIfNeeded();
    if (minutes.size) saveMinutes();
    watchTimer = setTimer(watch, WATCH_MS);
  }

  return {
    book, put, status,
    get: key => book.get(key) ?? null,
    start() { stopped = false; watch(); },
    stop() { stopped = true; clearTimer(watchTimer); clearTimer(retryTimer); clearTimer(flushTimer); flushTimer = null; if (socket) { const old = socket; socket = null; old.onclose = old.onerror = null; old.close(); } if (minutes.size) saveMinutes(); setState('off'); },
    /** After a new token, or when the PC wakes up. */
    reconnect() { retries = 0; clearTimer(retryTimer); retryTimer = null; if (socket) lost('Reconnecting'); else connect(); },
    addScreen(id, send) { screens.set(id, { send, keys: screens.get(id)?.keys ?? new Set() }); send('status', status()); },
    /** A page that reconnects can open its new line before the old one is seen to close. */
    dropScreen(id, send) { if (send && screens.get(id)?.send !== send) return; if (screens.delete(id)) subscribeSoon(); },
    follow(id, keys) {
      const screen = screens.get(id);
      if (!screen) return null;
      screen.keys = new Set(keys);
      subscribeSoon();
      return keys.map(key => book.get(key)).filter(Boolean);
    },
    /** Keys that stay live with no page open: lists, alerts, holdings. */
    keep(name, keys) { kept.set(name, keys); subscribeSoon(); },
    keptKeys: () => new Set([...kept.values()].flat()),
    followed: key => screens.size > 0 && [...screens.values()].some(screen => screen.keys.has(key)),
    tell: (type, body) => { for (const screen of screens.values()) screen.send(type, body); },
    screens: () => screens.size,
    onPrices(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    saveBook() {
      store.together(() => { for (const [key, quote] of book) { const { depth: _, ...rest } = quote; store.run('INSERT OR REPLACE INTO quotes VALUES (?,?,?)', key, JSON.stringify(rest), quote.seen ?? 0); } });
    },
    saveMinutes,
  };
}
export const testMessage = value => encode(FEED_RESPONSE, value);
