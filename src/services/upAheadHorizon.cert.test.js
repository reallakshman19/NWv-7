import { expect, it } from 'vitest';
import { upAheadHorizon } from './upAheadHorizon.js';
import { isUpAheadItemActive, upAheadExpiryMs } from './upAheadLifecycle.js';

const NOW = Date.parse('2026-12-22T06:00:00Z');
const DAY = 86_400_000;
const on = (category, days) => ({ category, city: 'Chennai', eventDateKey: new Date(NOW + days * DAY).toISOString().slice(0, 10) });

it('uses each type’s own look-ahead', () => {
  for (const [category, now, later] of [['events', 14, 90], ['movies', 30, 90], ['festivals', 30, 366], ['civic', 7, 7]]) {
    expect(upAheadHorizon(on(category, now), NOW)).toBe('now');
    expect(upAheadHorizon(on(category, now + 1), NOW)).toBe(later > now ? 'later' : 'beyond');
    expect(upAheadHorizon(on(category, later + 1), NOW)).toBe('beyond');
  }
  expect(upAheadHorizon({ category: 'alerts' }, NOW)).toBe('now');
});

it('keeps an opened film for 14 days and an undated weather alert for one', () => {
  const start = Date.parse('2026-12-10T00:00:00Z');
  const film = { category: 'movies', region: 'india', eventStartAt: start, eventDateKey: '2026-12-10', datePrecision: 'day',
    observedAt: start - 5 * DAY, publishedAt: start - 5 * DAY, expiryAt: start + 15 * DAY - 5.5 * 3_600_000 };
  expect(isUpAheadItemActive(film, start + 14 * DAY)).toBe(true);
  expect(isUpAheadItemActive(film, start + 15 * DAY)).toBe(false);
  expect(upAheadExpiryMs({ category: 'weather_alerts', city: 'Chennai', publishedAt: NOW })).toBe(NOW + DAY);
  expect(upAheadExpiryMs({ category: 'alerts', city: 'Chennai', publishedAt: NOW })).toBe(NOW + 1.5 * DAY);
});

it('ends a national item at midnight in its own country', () => {
  const item = { category: 'events', region: 'india', eventStartAt: Date.parse('2026-12-24T00:00:00Z'), eventDateKey: '2026-12-24', datePrecision: 'day', observedAt: NOW };
  expect(new Date(upAheadExpiryMs(item)).toISOString()).toBe('2026-12-24T18:30:00.000Z');
});
