/**
 * What NSE is doing now, when it opens next, and when each kind of data can
 * have changed. Built on the app's own session helper and holiday list.
 */
import { getMarketSessionState } from '../../utils/marketSession.js';
import {
  MARKET_TRADING_HOLIDAY_CALENDAR, NSE_CAPITAL_MARKET_CALENDAR_AUTHORITY,
} from '../../config/settings_market.js';

export const IST_OFFSET_MS = 330 * 60_000;
export const DAY_MS = 86_400_000;
const MINUTE = 60_000;
const OPEN_MIN = 9 * 60 + 15;
const CLOSE_MIN = 15 * 60 + 30;
// Since 7 Dec 2026 a closing auction sets the final prices of the larger stocks, and so of the
// indices, from 15:30 to 15:40 (SEBI circular of 15 Oct 2026).
const AUCTION_END_MIN = 15 * 60 + 40;
const PREOPEN_MIN = 9 * 60;

const HOLIDAY_NAMES = Object.freeze({
  '12-25': 'Christmas', '01-26': 'Republic Day', '05-01': 'Maharashtra Day', '10-02': 'Gandhi Jayanti',
  '04-14': 'Ambedkar Jayanti', '08-15': 'Independence Day',
  // These move from year to year.
  '2027-03-10': 'Eid al-Fitr', '2027-03-22': 'Holi', '2027-03-26': 'Good Friday', '2027-04-15': 'Ram Navami',
  '2027-04-19': 'Mahavir Jayanti', '2027-05-17': 'Bakri Eid', '2027-06-16': 'Muharram', '2027-10-29': 'Diwali',
});

/** Calendar date in India, as YYYY-MM-DD. */
export const istDate = now => new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
/** Minutes since midnight in India. */
export const istMinutes = now => Math.floor(((now + IST_OFFSET_MS) % DAY_MS) / MINUTE);
/** The instant of a clock time in India on a given date. */
export const istInstant = (date, minutes) => Date.parse(date + 'T00:00:00Z') - IST_OFFSET_MS + minutes * MINUTE;
const addDays = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10);
const weekday = date => new Date(date + 'T00:00:00Z').getUTCDay();

export const holidayYearKnown = year => Boolean(NSE_CAPITAL_MARKET_CALENDAR_AUTHORITY[year]);

export function isNseTradingDay(date, extraHolidays = []) {
  const day = weekday(date);
  if (day === 0 || day === 6) return false;
  const listed = MARKET_TRADING_HOLIDAY_CALENDAR[date.slice(0, 4)] ?? [];
  return !listed.includes(date) && !extraHolidays.includes(date);
}

export function nextNseHoliday(now, count = 1) {
  const today = istDate(now);
  return Object.values(MARKET_TRADING_HOLIDAY_CALENDAR).flat()
    .filter(date => date >= today).sort().slice(0, count)
    .map(date => ({ date, name: HOLIDAY_NAMES[date] ?? HOLIDAY_NAMES[date.slice(5)] ?? 'Market holiday' }));
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Last Tuesday of the month, moved earlier when that day is a holiday. */
export function monthlyExpiry(date) {
  const [year, month] = date.split('-').map(Number);
  let day = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  while (weekday(day) !== 2) day = addDays(day, -1);
  while (!isNseTradingDay(day)) day = addDays(day, -1);
  return day;
}

/** Trading day whose close is the newest one that exists at `now`. */
export function latestCloseDate(now) {
  let date = istDate(now);
  if (istMinutes(now) < AUCTION_END_MIN) date = addDays(date, -1);
  while (!isNseTradingDay(date)) date = addDays(date, -1);
  return date;
}

export function describeNseSession(now, extraHolidays = []) {
  const date = istDate(now);
  const minutes = istMinutes(now);
  const year = Number(date.slice(0, 4));
  const calendarKnown = holidayYearKnown(year);
  const state = getMarketSessionState({ now: new Date(now), tradingHolidays: extraHolidays });
  const special = NSE_CAPITAL_MARKET_CALENDAR_AUTHORITY[year]?.exceptionalSessionDates?.includes(date) ?? false;
  const tradingDay = isNseTradingDay(date, extraHolidays);
  const base = { calendarKnown, date, special, reason: state.reason };
  if (tradingDay && minutes >= OPEN_MIN && minutes < CLOSE_MIN) {
    return { ...base, open: true, phase: 'open', text: 'NSE open until 15:30 IST', changesAt: istInstant(date, CLOSE_MIN) };
  }
  if (tradingDay && minutes >= CLOSE_MIN && minutes < AUCTION_END_MIN) {
    return { ...base, open: false, phase: 'auction', text: 'NSE closing auction until 15:40 IST', changesAt: istInstant(date, AUCTION_END_MIN) };
  }
  if (tradingDay && minutes >= PREOPEN_MIN && minutes < OPEN_MIN) {
    return { ...base, open: false, phase: 'preopen', text: 'NSE pre-open. Trading starts 09:15 IST', changesAt: istInstant(date, OPEN_MIN) };
  }
  let next = tradingDay && minutes < OPEN_MIN ? date : addDays(date, 1);
  while (!isNseTradingDay(next, extraHolidays)) next = addDays(next, 1);
  const when = next === date ? 'today' : DAY_NAMES[weekday(next)] + ' ' + Number(next.slice(8));
  const special_ = special ? 'Special Diwali session today, see NSE for the time. ' : '';
  return {
    ...base, open: false, phase: 'closed', nextOpenDate: next,
    text: `${special_}NSE closed. Opens ${when} 09:15 IST`,
    changesAt: next === date ? istInstant(date, PREOPEN_MIN) : istInstant(next, PREOPEN_MIN),
  };
}

/**
 * When a provider box should load again: every 5 minutes while NSE trades,
 * once after the closing auction and once in the evening.
 */
export function nextWidgetReload(loadedAt, now, extraHolidays = []) {
  const session = describeNseSession(now, extraHolidays);
  if (session.open) return loadedAt + 5 * MINUTE;
  const date = istDate(now);
  if (session.phase === 'preopen' || session.nextOpenDate === date) return istInstant(date, OPEN_MIN);
  if (isNseTradingDay(date, extraHolidays)) {
    const marks = [AUCTION_END_MIN + 5, 18 * 60 + 30].map(minute => istInstant(date, minute));
    for (const mark of marks) if (loadedAt < mark) return mark;
  }
  return istInstant(session.nextOpenDate, OPEN_MIN);
}

// MFapi publishes at these India times.
const NAV_MINUTES = [3 * 60 + 9, 5 * 60 + 5, 10 * 60 + 5, 14 * 60 + 5, 18 * 60 + 5, 21 * 60 + 5];
export function nextNavUpdate(after) {
  const date = istDate(after);
  for (const day of [date, addDays(date, 1)]) {
    for (const minute of NAV_MINUTES) {
      const at = istInstant(day, minute);
      if (at > after) return at;
    }
  }
  return after + DAY_MS;
}
