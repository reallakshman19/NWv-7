/** Numbers as a trader reads them. Builds on Market_S, so both pages write figures the same way. */
import { formatClock, formatDay, formatNumber, NONE } from '../market-s/ui/format.js';

export { formatClock, formatDay, formatNumber, formatWhen, NONE } from '../market-s/ui/format.js';
const isNumber = value => typeof value === 'number' && Number.isFinite(value);

export function priceDigits(key = '', value = 0) {
  if (key.startsWith('FX|')) return Math.abs(value) >= 10 ? 2 : 4;
  return Math.abs(value) > 0 && Math.abs(value) < 1 ? 4 : 2;
}
export const formatPrice = (value, key) => (isNumber(value) ? formatNumber(value, priceDigits(key, value)) : NONE);
/** 7800000 becomes 78.0L and 12000000 becomes 1.20Cr. */
export function formatCount(value) {
  if (!isNumber(value)) return NONE;
  const size = Math.abs(value);
  if (size >= 1e7) return formatNumber(value / 1e7, 2) + 'Cr';
  if (size >= 1e5) return formatNumber(value / 1e5, 1) + 'L';
  return formatNumber(value, 0);
}
/** For moves: always signed. The value is already in percent. */
export function formatMove(value, digits = 2) {
  if (!isNumber(value)) return NONE;
  const text = Math.abs(value).toFixed(digits) + '%';
  return /[1-9]/.test(text) ? (value > 0 ? '+' : '−') + text : text;
}
export const formatSigned = (value, digits) => (isNumber(value) && value > 0 ? '+' : '') + formatNumber(value, digits);
export const moveOf = quote => (quote?.prev > 0 && quote.ltp > 0 ? (quote.ltp / quote.prev - 1) * 100 : null);
export const directionOf = value => (!isNumber(value) || Math.abs(value) < 0.005 ? 'flat' : value > 0 ? 'up' : 'down');

export const KINDS = Object.freeze({ price: 'Price', change: 'Move, in percent', percent: 'Percent', number: 'Number', count: 'Count (L, Cr)', times: 'Times', text: 'Text' });
export function formatKind(value, kind, { key, digits } = {}) {
  if (value === null || value === undefined) return NONE;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') return value;
  switch (kind) {
    case 'price': return digits === undefined ? formatPrice(value, key) : formatNumber(value, digits);
    case 'change': return formatMove(value, digits ?? 2);
    case 'percent': return formatNumber(value, digits ?? 1) + '%';
    case 'count': return formatCount(value);
    case 'times': return formatNumber(value, digits ?? 1) + 'x';
    case 'time': return formatClock(value);
    case 'day': return formatDay(dayText(value));
    default: return formatNumber(value, digits ?? (Math.abs(value) >= 1000 ? 0 : 2));
  }
}
export const dayText = number => String(number).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
export const ago = (at, now) => {
  if (!at) return 'never';
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  return seconds < 90 ? `${seconds} s ago` : seconds < 5_400 ? `${Math.round(seconds / 60)} min ago` : seconds < 129_600 ? `${Math.round(seconds / 3_600)} h ago` : `${Math.round(seconds / 86_400)} days ago`;
};
export const formatBytes = bytes => (bytes >= 1 << 30 ? (bytes / (1 << 30)).toFixed(1) + ' GB' : bytes >= 1 << 20 ? (bytes / (1 << 20)).toFixed(0) + ' MB' : Math.ceil(bytes / 1024) + ' KB');
