/** Figures from one daily line of prices or NAVs: returns, rolling returns, falls, ups and downs. Moves are fractions. */
import { addDays, dayNumber, dayText } from '../clock.mjs';

const YEAR = 365.25;
const daysBetween = (from, to) => (Date.parse(dayText(to)) - Date.parse(dayText(from))) / 86_400_000;
/** The same date some months earlier. 31 March less one month is the last day of February. */
export function monthsBefore(day, months) {
  const [year, month, date] = dayText(day).split('-').map(Number), index = year * 12 + month - 1 - months;
  const last = new Date(Date.UTC(Math.floor(index / 12), index % 12 + 1, 0)).getUTCDate();
  return Math.floor(index / 12) * 10_000 + (index % 12 + 1) * 100 + Math.min(date, last);
}
/** Where `day` falls: the last row on or before it, or -1. */
export function indexAt(rows, day) {
  let low = 0, high = rows.length - 1, found = -1;
  while (low <= high) { const middle = (low + high) >> 1; if (rows[middle].day <= day) { found = middle; low = middle + 1; } else high = middle - 1; }
  return found;
}
/** Growth over a period that ends at `end`. Null when the history does not reach back that far, or has a hole there. */
export function growth(rows, months, end = rows.length - 1, yearly = months > 12) {
  if (end < 1) return null;
  const target = monthsBefore(rows[end].day, months), start = indexAt(rows, target);
  if (start < 0 || daysBetween(rows[start].day, target) > 12) return null;
  const total = rows[end].c / rows[start].c;
  return yearly ? total ** (12 / months) - 1 : total - 1;
}
/** Every period of `months` months that ends on the last day of a month, or on the newest day. */
export function rolling(rows, months) {
  const out = [];
  for (let index = 0; index < rows.length; index += 1) {
    if (index < rows.length - 1 && Math.floor(rows[index + 1].day / 100) === Math.floor(rows[index].day / 100)) continue;
    const value = growth(rows, months, index);
    if (value !== null) out.push({ day: rows[index].day, value });
  }
  return out;
}
/** The deepest falls from a top, worst first: { from, to, fall, back }. `back` is the day the old top was reached again. */
export function falls(rows, count = 1) {
  const out = [];
  let top = rows[0], low = rows[0];
  const close = back => { if (low.c < top.c) out.push({ from: top.day, to: low.day, fall: low.c / top.c - 1, back }); };
  for (const row of rows) {
    if (row.c >= top.c) { close(row.day); top = row; low = row; }
    else if (row.c < low.c) low = row;
  }
  close(null);
  return out.sort((a, b) => a.fall - b.fall).slice(0, count);
}
/** How much a line moves around in a year. Steps that span a long gap are left out. */
export function swings(rows) {
  const steps = [];
  for (let index = 1; index < rows.length; index += 1) if (daysBetween(rows[index - 1].day, rows[index].day) <= 5) steps.push(Math.log(rows[index].c / rows[index - 1].c));
  if (steps.length < 60) return null;
  const mean = steps.reduce((sum, step) => sum + step, 0) / steps.length;
  return Math.sqrt(steps.reduce((sum, step) => sum + (step - mean) ** 2, 0) / (steps.length - 1)) * Math.sqrt(248);
}
export function byYear(rows) {
  const ends = new Map();
  for (const row of rows) ends.set(Math.floor(row.day / 10_000), row);
  let before = rows[0];
  return [...ends].map(([year, row]) => { const value = row.c / before.c - 1, whole = before.day < year * 10_000; before = row; return { year, value, whole }; });
}
/** The figures of a fund, a currency pair, a metal or a coin, under the same names a share's figures have. */
export function lineStats(rows) {
  if (!rows.length) return null;
  const last = rows.at(-1), year = rows.slice(Math.max(0, indexAt(rows, monthsBefore(last.day, 12)))), five = rows.slice(Math.max(0, indexAt(rows, monthsBefore(last.day, 60))));
  // Funds differ in age, so rolling returns and falls only look at the last five years.
  const since = monthsBefore(last.day, 60), three = rolling(rows, 36).filter(row => row.day >= since).map(row => row.value), [worst] = falls(five), weekAt = indexAt(rows, dayNumber(addDays(dayText(last.day), -7)));
  return {
    day: last.day, first: rows[0].day, count: rows.length, pc: rows.at(-2)?.c ?? null,
    week: weekAt < 0 ? null : last.c / rows[weekAt].c - 1, month: growth(rows, 1), month3: growth(rows, 3), month6: growth(rows, 6), year: growth(rows, 12), year3: growth(rows, 36), year5: growth(rows, 60),
    whole: daysBetween(rows[0].day, last.day) > YEAR ? (last.c / rows[0].c) ** (YEAR / daysBetween(rows[0].day, last.day)) - 1 : null,
    high52: Math.max(...year.map(row => row.c)), low52: Math.min(...year.map(row => row.c)),
    roll3: three.length >= 6 ? three.reduce((sum, value) => sum + value, 0) / three.length : null, roll3Low: three.length >= 6 ? Math.min(...three) : null,
    fall: worst?.fall ?? null, fallFrom: worst?.from ?? null, fallTo: worst?.to ?? null, swings: swings(five), trend: rows.slice(-22).map(row => row.c),
  };
}
/** Several lines over the days they share, each starting at 100, with how closely their weekly steps match. */
export function compareLines(lines, from = 0) {
  const start = Math.max(from, ...lines.map(rows => rows[0]?.day ?? Infinity)), end = Math.min(...lines.map(rows => rows.at(-1)?.day ?? -Infinity));
  if (!(start < end)) return null;
  // A holiday in one market must not drop the day for all, so each line keeps its last price.
  const days = [...new Set(lines.flatMap(rows => rows.filter(row => row.day >= start && row.day <= end).map(row => row.day)))].sort((a, b) => a - b);
  const cut = lines.map(rows => { let at = indexAt(rows, days[0]); return days.map(day => { while (at + 1 < rows.length && rows[at + 1].day <= day) at += 1; return { day, c: rows[Math.max(0, at)].c }; }); });
  const weekly = cut.map(rows => { const weeks = rows.filter((_, index) => index % 5 === 0); return weeks.slice(1).map((row, index) => row.c / weeks[index].c - 1); });
  const alike = weekly.map(a => weekly.map(b => {
    if (a.length < 12) return null;
    const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length, x = mean(a), y = mean(b);
    const top = a.reduce((sum, value, index) => sum + (value - x) * (b[index] - y), 0), under = Math.sqrt(a.reduce((sum, value) => sum + (value - x) ** 2, 0) * b.reduce((sum, value) => sum + (value - y) ** 2, 0));
    return under ? top / under : null;
  }));
  const years = daysBetween(days[0], days.at(-1)) / YEAR;
  return {
    from: days[0], to: days.at(-1), days, alike,
    lines: cut.map(rows => {
      const total = rows.at(-1).c / rows[0].c;
      return { points: rows.map(row => row.c / rows[0].c * 100), gain: total - 1, yearly: years > 1 ? total ** (1 / years) - 1 : null, fall: falls(rows)[0]?.fall ?? 0, swings: swings(rows) };
    }),
  };
}
