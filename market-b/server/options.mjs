/** Option chains: fetched while someone looks, and every five minutes for the indices you choose. */
import { chainFigures, futureReading } from './calc/options.mjs';
import { dayNumber, dayText, istInstant } from './clock.mjs';
import { NIFTY } from './symbols.mjs';

const FRESH_MS = 4_000, CLOSED_FRESH_MS = 10 * 60_000, SNAP_MS = 5 * 60_000;
export const DEFAULT_KEPT = [NIFTY, 'NSE_INDEX|Nifty Bank'];

export function createOptions({ store, clock, upstox, live, symbols, log = () => {} }) {
  const chains = new Map(), flights = new Map(), viewed = new Map();
  const nameOf = key => symbols.optionUnders().find(row => row.key === key)?.name ?? symbols.get(key)?.symbol ?? key;
  const settings = () => store.doc('settings', 'options') ?? {};
  const keptKeys = () => settings().kept ?? DEFAULT_KEPT;

  async function chain(key, expiry, { background = false } = {}) {
    const id = key + '|' + expiry, held = chains.get(id);
    viewed.set(id, clock.now());
    const session = clock.session(), trading = ['open', 'auction', 'late'].includes(session.phase) || (key.startsWith('MCX') && session.mcxOpen);
    if (held && clock.now() - held.at < (trading ? FRESH_MS : CLOSED_FRESH_MS)) return held;
    if (!flights.has(id)) {
      flights.set(id, (async () => {
        const value = await upstox.chain(key, dayText(expiry), background);
        if (!value.strikes.length) throw Object.assign(new Error('Upstox has no options for that date'), { status: 404 });
        const lot = store.get("SELECT lot FROM instruments WHERE underlying=? AND expiry=? AND type='CE' LIMIT 1", key, expiry)?.lot ?? null;
        const result = { key, expiry, at: clock.now(), ...value, figures: chainFigures(value), lot };
        chains.set(id, result);
        if (result.figures.pcr !== null && expiry === symbols.expiries(key)[0]) live.put('PCR|' + nameOf(key), { ltp: result.figures.pcr, t: result.at }, 'options');
        try { keep(result, trading); } catch (error) { log('An option snapshot was not kept: ' + error.message); }
        return result;
      })().finally(() => flights.delete(id)));
    }
    try { return await flights.get(id); }
    catch (error) { if (held) return { ...held, stale: error.message }; throw error; }
  }
  /** Every five minutes while trading, the strikes near the price are kept for 60 days. */
  function keep(result, trading) {
    if (!trading) return;
    const slot = Math.floor(clock.now() / SNAP_MS) * SNAP_MS, id = result.key + '|' + result.expiry;
    if (store.get("SELECT 1 AS found FROM snaps WHERE kind='chain' AND key=? AND t=?", id, slot)) return;
    const middle = result.strikes.findIndex(row => row.strike === result.figures.atm);
    const near = result.strikes.slice(Math.max(0, middle - 30), middle + 31);
    const short = item => [item.ltp, item.oi, item.iv, item.v];
    store.snap('chain', id, slot, { figures: result.figures, rows: near.map(row => [row.strike, ...short(row.call), ...short(row.put)]) });
  }
  async function snapKept() {
    const failures = [];
    for (const key of keptKeys()) {
      const expiry = symbols.expiries(key)[0];
      if (!expiry) continue;
      try { await chain(key, expiry, { background: true }); } catch (error) { failures.push(error); }
    }
    if (failures.length) log('Option snapshots: ' + failures[0].message);
  }
  /** The put-call ratio through a day: own snapshots first, else Upstox's own record of the day. */
  async function ratioDay(key, expiry, date) {
    const from = istInstant(date, 0), rows = store.snaps('chain', key + '|' + expiry, from, from + 86_399_999)
      .map(row => ({ t: row.t, pcr: row.figures.pcr, spot: row.figures.spot, maxPain: row.figures.maxPain }));
    if (rows.length >= 6) return { from: 'kept', rows };
    const theirs = await upstox.putCallDay(key, dayText(expiry), date);
    const minutes = text => { const [hour, minute] = text.split(':').map(Number); return hour * 60 + minute; };
    return { from: 'Upstox', rows: theirs.map(row => ({ t: istInstant(date, minutes(row.time)), pcr: row.pcr, spot: row.spot })) };
  }
  return {
    chain, snapKept, ratioDay, keptKeys,
    unders: () => symbols.optionUnders().map(row => ({ key: row.key, name: row.name, symbol: symbols.get(row.key)?.symbol ?? row.name, segment: row.segment, next: row.next })),
    /** One earlier moment of a day, in the same shape as a live chain. */
    earlier(key, expiry, t) {
      const row = store.get("SELECT t,json FROM snaps WHERE kind='chain' AND key=? AND t<=? ORDER BY t DESC LIMIT 1", key + '|' + expiry, t);
      if (!row) return null;
      const { figures, rows } = JSON.parse(row.json);
      const long = ([ltp, oi, iv, v]) => ({ ltp, oi, iv, v, prev: null, oiPrev: null, delta: null });
      return { key, expiry, at: row.t, spot: figures.spot, figures, strikes: rows.map(([strike, ...rest]) => ({ strike, call: long(rest.slice(0, 4)), put: long(rest.slice(4)) })) };
    },
    times: (key, expiry, date) => store.all("SELECT t FROM snaps WHERE kind='chain' AND key=? AND t BETWEEN ? AND ? ORDER BY t", key + '|' + expiry, istInstant(date, 0), istInstant(date, 1440)).map(row => row.t),
    /** Futures with what price and open interest say together. */
    futures({ segment = 'NSE_FO', expiry } = {}) {
      const list = symbols.futures().filter(row => row.segment === segment);
      const expiries = [...new Set(list.map(row => row.expiry))];
      const chosen = expiry && expiries.includes(expiry) ? expiry : segment === 'MCX_FO' ? null : expiries[0];
      const first = new Set();
      const rows = list.filter(row => (chosen ? row.expiry === chosen : !first.has(row.name) && first.add(row.name))).map(row => {
        const quote = live.get(row.key), spot = live.get(row.underlying);
        const change = quote?.prev ? (quote.ltp / quote.prev - 1) * 100 : null, oiChange = quote?.oiPrev > 0 && quote.oi > 0 ? (quote.oi / quote.oiPrev - 1) * 100 : null;
        return { key: row.key, symbol: row.symbol, name: row.name, expiry: row.expiry, lot: row.lot, ltp: quote?.ltp ?? null, change, oi: quote?.oi ?? null, oiChange, volume: quote?.v ?? null, over: quote?.ltp && spot?.ltp ? quote.ltp - spot.ltp : null, reading: futureReading(change, oiChange), t: quote?.t ?? null };
      });
      return { segment, expiry: chosen, expiries, rows };
    },
    today: () => dayNumber(clock.latestSession()),
    viewed,
  };
}
