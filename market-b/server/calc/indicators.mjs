/** Price indicators. Every function takes oldest-first arrays and leaves null where there is too little history. */
export function sma(values, length) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let index = 0; index < values.length; index += 1) {
    sum += values[index];
    if (index >= length) sum -= values[index - length];
    if (index >= length - 1) out[index] = sum / length;
  }
  return out;
}

export function ema(values, length) {
  const out = new Array(values.length).fill(null);
  if (values.length < length) return out;
  const weight = 2 / (length + 1);
  let value = values.slice(0, length).reduce((sum, item) => sum + item, 0) / length;
  out[length - 1] = value;
  for (let index = length; index < values.length; index += 1) out[index] = value = values[index] * weight + value * (1 - weight);
  return out;
}

/** Wilder's RSI and ATR. */
export function rsi(closes, length = 14) {
  const out = new Array(closes.length).fill(null);
  if (closes.length <= length) return out;
  let up = 0, down = 0;
  for (let index = 1; index < closes.length; index += 1) {
    const move = closes[index] - closes[index - 1];
    const gain = Math.max(move, 0), loss = Math.max(-move, 0);
    if (index <= length) { up += gain / length; down += loss / length; }
    else { up = (up * (length - 1) + gain) / length; down = (down * (length - 1) + loss) / length; }
    if (index >= length) out[index] = down === 0 ? (up === 0 ? 50 : 100) : 100 - 100 / (1 + up / down);
  }
  return out;
}

export function atr(bars, length = 14) {
  const out = new Array(bars.length).fill(null);
  if (bars.length <= length) return out;
  let value = 0;
  for (let index = 1; index < bars.length; index += 1) {
    const { h, l } = bars[index], before = bars[index - 1].c;
    const range = Math.max(h - l, Math.abs(h - before), Math.abs(l - before));
    if (index <= length) value += range / length; else value = (value * (length - 1) + range) / length;
    if (index >= length) out[index] = value;
  }
  return out;
}

export function macd(closes, fast = 12, slow = 26, signal = 9) {
  const a = ema(closes, fast), b = ema(closes, slow);
  const line = closes.map((_, index) => (a[index] === null || b[index] === null ? null : a[index] - b[index]));
  const start = line.findIndex(value => value !== null);
  const smooth = start < 0 ? [] : ema(line.slice(start), signal);
  return line.map((value, index) => ({ line: value, signal: smooth[index - start] ?? null }));
}

export function bollinger(closes, length = 20, width = 2) {
  const middle = sma(closes, length);
  return closes.map((_, index) => {
    if (middle[index] === null) return null;
    const part = closes.slice(index - length + 1, index + 1);
    const spread = Math.sqrt(part.reduce((sum, value) => sum + (value - middle[index]) ** 2, 0) / length) * width;
    return { middle: middle[index], upper: middle[index] + spread, lower: middle[index] - spread };
  });
}

/** Classic floor-trader levels from the day before. */
export function pivots({ h, l, c }) {
  const p = (h + l + c) / 3;
  return { p, r1: 2 * p - l, s1: 2 * p - h, r2: p + h - l, s2: p - h + l };
}

const last = list => list.at(-1) ?? null;
const change = (closes, back) => (closes.length > back && closes.at(-1 - back) > 0 ? closes.at(-1) / closes.at(-1 - back) - 1 : null);
export const DAYS_A_YEAR = 248;

/**
 * What a scan needs from a share's own past. `bars` ends with the last finished day, so today's
 * live price is compared with averages that do not already contain it.
 */
export function dailyStats(bars) {
  if (!bars.length) return null;
  const closes = bars.map(bar => bar.c), year = bars.slice(-DAYS_A_YEAR), month = bars.slice(-20);
  const top = list => list.reduce((best, bar) => Math.max(best, bar.h ?? bar.c), -Infinity);
  const bottom = list => list.reduce((best, bar) => Math.min(best, bar.l ?? bar.c), Infinity);
  const yesterday = bars.at(-1);
  const recent = closes.slice(-400);
  const yearly = years => { const move = change(closes, DAYS_A_YEAR * years); return move === null ? null : (1 + move) ** (1 / years) - 1; };
  return {
    day: yesterday.day, count: bars.length, pc: yesterday.c, ph: yesterday.h, pl: yesterday.l,
    sma20: last(sma(recent, 20)), sma50: last(sma(recent, 50)), sma200: last(sma(recent, 200)), ema9: last(ema(recent, 9)), ema20: last(ema(recent, 20)), ema50: last(ema(recent, 50)),
    rsi: last(rsi(recent)), atr: last(atr(bars.slice(-200))), vol20: month.length === 20 ? month.reduce((sum, bar) => sum + (bar.v ?? 0), 0) / 20 : null,
    high20: top(month), low20: bottom(month), high52: top(year), low52: bottom(year), highAll: top(bars),
    week: change(closes, 5), month: change(closes, 21), month3: change(closes, 62), month6: change(closes, 124), year: change(closes, DAYS_A_YEAR), year3: yearly(3), year5: yearly(5),
    // For a live RSI: the averages after yesterday, so today's move can be added without the whole history.
    closes: closes.slice(-60),
  };
}
export const liveRsi = (stats, price) => (stats?.closes?.length > 14 ? last(rsi([...stats.closes, price])) : null);
