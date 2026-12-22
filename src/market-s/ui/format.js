/** Numbers, changes and times, written the same way on every tab. Times are India time. */
import { istDate, IST_OFFSET_MS } from '../refresh/nseClock.js';

const formats = new Map();
function grouped(digits) {
  if (!formats.has(digits)) {
    formats.set(digits, new Intl.NumberFormat('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  }
  return formats.get(digits);
}

export const NONE = '–';
const isNumber = value => typeof value === 'number' && Number.isFinite(value);

export function formatNumber(value, digits) {
  if (!isNumber(value)) return NONE;
  const size = Math.abs(value);
  const text = grouped(digits ?? (size >= 1000 ? 0 : size >= 1 || size === 0 ? 2 : 4)).format(size);
  return value < 0 && /[1-9]/.test(text) ? '−' + text : text;
}

/** 0.0123 becomes +1.2%. A change that rounds to nothing has no sign. */
export function formatChange(value, digits = 1) {
  if (!isNumber(value)) return NONE;
  const text = Math.abs(value * 100).toFixed(digits) + '%';
  return /[1-9]/.test(text) ? (value > 0 ? '+' : '−') + text : text;
}
export const directionOf = (value, digits = 1) => {
  const text = formatChange(value, digits);
  return text.startsWith('+') ? 'up' : text.startsWith('−') ? 'down' : 'flat';
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-12-21' becomes 21 Dec, or 21 Dec 2025 when the year is not this one. */
export function formatDay(date, now = Date.now()) {
  const [year, month, day] = String(date).split('-').map(Number);
  if (!MONTHS[month - 1] || !day) return NONE;
  return `${day} ${MONTHS[month - 1]}` + (String(year) === istDate(now).slice(0, 4) ? '' : ' ' + year);
}
export const formatClock = at => (isNumber(at) ? new Date(at + IST_OFFSET_MS).toISOString().slice(11, 16) : NONE);
/** Clock time for today, day and time before that. */
export function formatWhen(at, now = Date.now()) {
  if (!isNumber(at)) return NONE;
  const date = istDate(at);
  return date === istDate(now) ? formatClock(at) : `${formatDay(date, now)}, ${formatClock(at)}`;
}
export const isLive = (at, now = Date.now()) => isNumber(at) && now - at < 120_000 && now - at > -60_000;
