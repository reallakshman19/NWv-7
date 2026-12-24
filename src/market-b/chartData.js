/** Shapes price history for the chart. */
import { bollinger, ema, macd, rsi, sma } from '../../market-b/server/calc/indicators.mjs';
import { dayText } from './format.js';

export const SIZES = Object.freeze([['1', '1m'], ['3', '3m'], ['5', '5m'], ['15', '15m'], ['60', '1h'], ['D', 'D'], ['W', 'W'], ['M', 'M']]);
/** Trading days to fetch for each bar length. */
export const DAYS_FOR = Object.freeze({ 1: 2, 3: 5, 5: 10, 15: 30, 60: 90 });
export const STUDIES = Object.freeze({ vwap: 'VWAP', ema20: 'EMA 20', ema50: 'EMA 50', sma50: '50-day or 50-bar average', sma200: '200-day or 200-bar average', bands: 'Bollinger bands', rsi: 'RSI', macd: 'MACD', levels: 'Levels: day before, first 15 minutes, pivots' });
const IST_MINUTES = 330;

/** Weeks start on Monday. */
const bucketOf = (day, size) => {
  if (size === 'M') return day.slice(0, 7) + '-01';
  const time = Date.parse(day + 'T00:00:00Z'), back = (new Date(time).getUTCDay() + 6) % 7;
  return new Date(time - back * 86_400_000).toISOString().slice(0, 10);
};
/** Rows from the server become bars with a time the chart can place. Minutes are shown in India time. */
export function barsOf(rows, size) {
  if (!/^[DWM]$/.test(size)) return rows.map(row => ({ time: (row.t + IST_MINUTES) * 60, open: row.o, high: row.h, low: row.l, close: row.c, volume: row.v ?? 0 }));
  const days = rows.map(row => ({ time: dayText(row.day), open: row.o ?? row.c, high: row.h ?? row.c, low: row.l ?? row.c, close: row.c, volume: row.v ?? 0 }));
  if (size === 'D') return days;
  const out = [];
  for (const bar of days) {
    const time = bucketOf(bar.time, size), last = out.at(-1);
    if (last?.time === time) { last.high = Math.max(last.high, bar.high); last.low = Math.min(last.low, bar.low); last.close = bar.close; last.volume += bar.volume; }
    else out.push({ ...bar, time });
  }
  return out;
}
/** Puts the newest price into the last bar, or starts the next one. Null when the price is older than the chart. */
export function withPrice(last, quote, size) {
  if (!last || !(quote?.ltp > 0) || !quote.t) return null;
  const minute = Math.floor(quote.t / 60_000) + IST_MINUTES;
  if (/^[DWM]$/.test(size)) {
    const day = new Date(minute * 60_000).toISOString().slice(0, 10), time = size === 'D' ? day : bucketOf(day, size);
    if (time < last.time) return null;
    if (time === last.time) return { ...last, close: quote.ltp, high: Math.max(last.high, quote.ltp, size === 'D' ? quote.h ?? 0 : 0), low: Math.min(last.low, quote.ltp, size === 'D' && quote.l > 0 ? quote.l : Infinity) };
    return size === 'D' ? { time, open: quote.o ?? quote.ltp, high: quote.h ?? quote.ltp, low: quote.l ?? quote.ltp, close: quote.ltp, volume: quote.v ?? 0 } : { time, open: quote.o ?? quote.ltp, high: quote.ltp, low: quote.ltp, close: quote.ltp, volume: 0 };
  }
  const step = Number(size), open = Math.floor(minute / 1_440) * 1_440 + 555;
  const time = (open + Math.floor((minute - open) / step) * step) * 60;
  if (time < last.time) return null;
  if (time === last.time) return { ...last, close: quote.ltp, high: Math.max(last.high, quote.ltp), low: Math.min(last.low, quote.ltp) };
  return { time, open: quote.ltp, high: quote.ltp, low: quote.ltp, close: quote.ltp, volume: 0 };
}

/** The volume-weighted average price starts again every day. */
export function vwap(bars) {
  let day = null, money = 0, shares = 0;
  return bars.map(bar => {
    const own = Math.floor(bar.time / 86_400);
    if (own !== day) { day = own; money = 0; shares = 0; }
    money += (bar.high + bar.low + bar.close) / 3 * bar.volume; shares += bar.volume;
    return shares > 0 ? money / shares : null;
  });
}
const points = (bars, values) => bars.map((bar, index) => (Number.isFinite(values[index]) ? { time: bar.time, value: values[index] } : { time: bar.time }));
/** Lines for the chosen studies: [{ id, name, colour (1-4), pane, points, dashed }] */
export function studiesOf(bars, chosen, size) {
  const closes = bars.map(bar => bar.close), out = [], has = name => chosen.includes(name);
  if (has('vwap') && !/^[DWM]$/.test(size)) out.push({ id: 'vwap', name: 'VWAP', colour: 4, points: points(bars, vwap(bars)) });
  if (has('ema20')) out.push({ id: 'ema20', name: 'EMA 20', colour: 1, points: points(bars, ema(closes, 20)) });
  if (has('ema50')) out.push({ id: 'ema50', name: 'EMA 50', colour: 2, points: points(bars, ema(closes, 50)) });
  if (has('sma50')) out.push({ id: 'sma50', name: 'Average 50', colour: 3, points: points(bars, sma(closes, 50)) });
  if (has('sma200')) out.push({ id: 'sma200', name: 'Average 200', colour: 2, points: points(bars, sma(closes, 200)) });
  if (has('bands')) { const bands = bollinger(closes); for (const side of ['upper', 'lower']) out.push({ id: side, name: 'Band, ' + side, colour: 3, dashed: true, points: points(bars, bands.map(band => band?.[side])) }); }
  if (has('rsi')) out.push({ id: 'rsi', name: 'RSI', colour: 1, pane: 'rsi', points: points(bars, rsi(closes)) });
  if (has('macd')) { const lines = macd(closes); out.push({ id: 'macd', name: 'MACD', colour: 1, pane: 'macd', points: points(bars, lines.map(item => item.line)) }, { id: 'signal', name: 'Signal', colour: 2, pane: 'macd', points: points(bars, lines.map(item => item.signal)) }); }
  // An index has no volume, so it has no VWAP either.
  return out.filter(line => line.points.some(point => point.value !== undefined));
}
