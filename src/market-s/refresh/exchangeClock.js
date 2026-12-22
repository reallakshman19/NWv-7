/** Opening times of exchanges outside India, told in the reader's own time. */
import { DAY_MS } from './nseClock.js';

// Regular hours in each exchange's own time zone. Exchange holidays are not checked.
export const EXCHANGES = [
  ['Tokyo', 'Asia/Tokyo', 9 * 60, 15 * 60 + 30], ['London', 'Europe/London', 8 * 60, 16 * 60 + 30],
  ['New York', 'America/New_York', 9 * 60 + 30, 16 * 60],
];
const partsIn = (zone, at) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(at).map(part => [part.type, part.value]));
  return { weekend: ['Sat', 'Sun'].includes(parts.weekday), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
};
export const localTime = at => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(at);

/** What an exchange is doing, in the reader's own time. */
export function exchangeState(zone, open, close, now) {
  const { weekend, minutes } = partsIn(zone, now);
  const at = minute => now + (minute - minutes) * 60_000 - now % 60_000;
  if (!weekend && minutes >= open && minutes < close) return { open: true, text: `open to ${localTime(at(close))}` };
  if (!weekend && minutes < open) return { open: false, text: `opens ${localTime(at(open))}` };
  let next = at(open) + DAY_MS;
  while (partsIn(zone, next).weekend) next += DAY_MS;
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(next);
  return { open: false, text: `closed, opens ${day} ${localTime(next)}` };
}
export const localDay = at => new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(at);
