import { describe, expect, it } from 'vitest';
import { describeNseSession, isNseTradingDay, istDate, latestCloseDate, monthlyExpiry, nextNavUpdate, nextNseHoliday, nextWidgetReload } from './nseClock.js';

const at = text => Date.parse(text + '+05:30');
const iso = value => new Date(value + 330 * 60_000).toISOString().slice(0, 16).replace('T', ' ');

describe('NSE clock', () => {
  it.each([
    ['2026-12-22T08:59', 'closed', 'NSE closed. Opens today 09:15 IST'],
    ['2026-12-22T09:05', 'preopen', 'NSE pre-open. Trading starts 09:15 IST'],
    ['2026-12-22T09:15', 'open', 'NSE open until 15:30 IST'],
    ['2026-12-22T15:29', 'open', 'NSE open until 15:30 IST'],
    ['2026-12-22T15:30', 'auction', 'NSE closing auction until 15:40 IST'],
    ['2026-12-22T15:40', 'closed', 'NSE closed. Opens Wed 23 09:15 IST'],
    ['2026-12-24T18:00', 'closed', 'NSE closed. Opens Mon 28 09:15 IST'],
    ['2026-12-25T11:00', 'closed', 'NSE closed. Opens Mon 28 09:15 IST'],
  ])('%s is %s', (time, phase, text) => {
    expect(describeNseSession(at(time))).toMatchObject({ phase, text });
  });

  it('says so when the holiday list for the year is missing', () => {
    expect(describeNseSession(at('2026-12-31T12:00')).calendarKnown).toBe(true);
    expect(describeNseSession(at('2027-01-04T12:00')).calendarKnown).toBe(true);
    expect(describeNseSession(at('2028-01-04T12:00')).calendarKnown).toBe(false);
  });

  it('knows trading days, closes, holidays and monthly expiry', () => {
    expect(isNseTradingDay('2026-12-25')).toBe(false);
    expect(isNseTradingDay('2026-12-26')).toBe(false);
    expect(latestCloseDate(at('2026-12-22T15:00'))).toBe('2026-12-21');
    expect(latestCloseDate(at('2026-12-22T15:35'))).toBe('2026-12-21');
    expect(latestCloseDate(at('2026-12-22T15:41'))).toBe('2026-12-22');
    expect(latestCloseDate(at('2026-12-27T15:00'))).toBe('2026-12-24');
    expect(nextNseHoliday(at('2026-12-22T15:00'))).toEqual([{ date: '2026-12-25', name: 'Christmas' }]);
    expect(nextNseHoliday(at('2026-12-26T15:00'), 3).map(row => row.name)).toEqual(['Republic Day', 'Eid al-Fitr', 'Holi']);
    expect(describeNseSession(at('2027-10-29T12:00'))).toMatchObject({ open: false, special: true, text: 'Special Diwali session today, see NSE for the time. NSE closed. Opens Mon 1 09:15 IST' });
    expect(monthlyExpiry('2026-12-22')).toBe('2026-12-29');
    expect(istDate(at('2026-12-22T00:10'))).toBe('2026-12-22');
  });

  it.each([
    ['open: every 5 minutes', '2026-12-22T11:00', '2026-12-22T11:00', '2026-12-22 11:05'],
    ['before the open: at the open', '2026-12-22T08:00', '2026-12-22T08:00', '2026-12-22 09:15'],
    ['during the closing auction: after it', '2026-12-22T15:28', '2026-12-22T15:31', '2026-12-22 15:45'],
    ['opened during the auction: after it', '2026-12-22T15:36', '2026-12-22T15:41', '2026-12-22 15:45'],
    ['then once in the evening', '2026-12-22T15:45', '2026-12-22T15:46', '2026-12-22 18:30'],
    ['then at the next open', '2026-12-22T18:31', '2026-12-22T19:00', '2026-12-23 09:15'],
    ['weekend: at the next open', '2026-12-26T10:00', '2026-12-26T10:00', '2026-12-28 09:15'],
  ])('widget reload, %s', (_, loaded, now, next) => {
    expect(iso(nextWidgetReload(at(loaded), at(now)))).toBe(next);
  });

  it('fund NAVs follow the times MFapi updates', () => {
    expect(iso(nextNavUpdate(at('2026-12-22T15:00')))).toBe('2026-12-22 18:05');
    expect(iso(nextNavUpdate(at('2026-12-22T21:05')))).toBe('2026-12-23 03:09');
  });
});
