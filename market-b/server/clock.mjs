/**
 * Trading hours in India, as of the changes of 7 December 2026 (SEBI circular of 15 Oct 2026):
 * shares trade until 15:30, a closing auction runs to 15:40, futures and options trade until 15:45.
 */
import { DAY_MS, istDate, istInstant, istMinutes } from '../../src/market-s/refresh/nseClock.js';
import { MARKET_TRADING_HOLIDAY_CALENDAR, NSE_CAPITAL_MARKET_CALENDAR_AUTHORITY } from '../../src/config/settings_market.js';

export { DAY_MS, istDate, istInstant, istMinutes };
export const clockTime = text => { const [hour, minute] = text.split(':').map(Number); return hour * 60 + minute; };
export const addDays = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10);
export const weekday = date => new Date(date + 'T00:00:00Z').getUTCDay();
/** YYYY-MM-DD as the number YYYYMMDD, and back. */
export const dayNumber = date => Number(date.replaceAll('-', ''));
export const dayText = number => String(number).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');

export const HOURS = Object.freeze({
  preopen: clockTime('09:00'), open: clockTime('09:15'), close: clockTime('15:30'),
  auctionEnd: clockTime('15:40'), derivativesEnd: clockTime('15:45'), mcxOpen: clockTime('09:00'), mcxClose: clockTime('23:30'),
});

/** `holidays` holds what the exchange's own list adds to the list in the app: Map of date to name. */
export function createClock({ now = Date.now, holidays = () => new Map() } = {}) {
  const isTradingDay = date => weekday(date) !== 0 && weekday(date) !== 6 &&
    !(MARKET_TRADING_HOLIDAY_CALENDAR[date.slice(0, 4)] ?? []).includes(date) && !holidays().has(date);
  const step = (date, by) => { let day = addDays(date, by); while (!isTradingDay(day)) day = addDays(day, by); return day; };
  const clock = {
    now,
    today: () => istDate(now()),
    minutes: () => istMinutes(now()),
    isTradingDay,
    nextTradingDay: date => step(date, 1),
    previousTradingDay: date => step(date, -1),
    /** The newest day whose closing prices are final. */
    latestClose() {
      const today = clock.today();
      return isTradingDay(today) && clock.minutes() >= HOURS.derivativesEnd ? today : clock.previousTradingDay(today);
    },
    /** The newest day that has traded at all. */
    latestSession() {
      const today = clock.today();
      return isTradingDay(today) && clock.minutes() >= HOURS.open ? today : clock.previousTradingDay(today);
    },
    calendarKnown: () => Boolean(NSE_CAPITAL_MARKET_CALENDAR_AUTHORITY[clock.today().slice(0, 4)]) ||
      [...holidays().keys()].some(date => date.startsWith(clock.today().slice(0, 4))),
    session() {
      const date = clock.today();
      const at = clock.minutes();
      const trading = isTradingDay(date);
      const until = minute => istInstant(date, minute);
      const base = { date, trading, mcxOpen: trading && at >= HOURS.mcxOpen && at < HOURS.mcxClose, calendarKnown: clock.calendarKnown() };
      if (trading && at >= HOURS.preopen && at < HOURS.open) return { ...base, phase: 'preopen', text: 'NSE pre-open. Trading starts 09:15 IST', changesAt: until(HOURS.open) };
      if (trading && at >= HOURS.open && at < HOURS.close) return { ...base, phase: 'open', text: 'NSE open until 15:30 IST', changesAt: until(HOURS.close) };
      if (trading && at >= HOURS.close && at < HOURS.auctionEnd) return { ...base, phase: 'auction', text: 'NSE closing auction until 15:40 IST', changesAt: until(HOURS.auctionEnd) };
      if (trading && at >= HOURS.auctionEnd && at < HOURS.derivativesEnd) return { ...base, phase: 'late', text: 'Futures and options trade until 15:45 IST', changesAt: until(HOURS.derivativesEnd) };
      const next = trading && at < HOURS.preopen ? date : clock.nextTradingDay(date);
      const name = next === date ? 'today' : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday(next)] + ' ' + Number(next.slice(8));
      return { ...base, phase: 'closed', text: `NSE closed. Opens ${name} 09:15 IST`, nextOpen: next, changesAt: istInstant(next, HOURS.preopen) };
    },
    /** Prices can move now, on any exchange this program follows. */
    moving: () => { const session = clock.session(); return session.phase !== 'closed' || session.mcxOpen; },
  };
  return clock;
}
