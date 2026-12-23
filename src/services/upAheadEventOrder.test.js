import { describe, expect, it } from 'vitest';
import { eventOrder, orderEvents } from './upAheadEventOrder.js';
import { DEFAULT_SETTINGS } from '../utils/storage.js';
import { createSettingsBackup } from '../utils/settingsBackup.js';

const NOW = Date.parse('2026-12-23T19:00:00Z'); // 24 Dec 00:30 in Chennai, 23 Dec 23:00 in Muscat
const at = value => Date.parse(value);
const event = (title, start, end, extra = {}) => ({ title, city: 'Chennai', category: 'events', datePrecision: 'time', eventStartAt: at(start), eventEndAt: end ? at(end) : null, ...extra });
const course = event('Long course', '2026-12-19T10:00:00+05:30', '2027-02-06T18:00:00+05:30');
const yesterday = event('Began yesterday', '2026-12-23T10:00:00+05:30', '2026-12-26T18:00:00+05:30');
const evening = event('This evening', '2026-12-24T19:00:00+05:30');
const morning = event('This morning', '2026-12-24T09:00:00+05:30', '2027-01-10T18:00:00+05:30');
const newYear = event('New Year', '2026-12-31T20:00:00+05:30');
const FEED = [course, yesterday, newYear, evening, morning];
const titles = result => result.items.map(item => item.title);

describe('order of the Events tab', () => {
  it('shows new events first, soonest on top, then running ones, first to end on top', () => {
    const result = orderEvents(FEED, 'new', NOW);
    expect(titles(result)).toEqual(['This morning', 'This evening', 'New Year', 'Began yesterday', 'Long course']);
    expect(result.runningFrom).toBe(3);
  });
  it('uses the calendar day of the event’s own city', () => {
    const muscat = event('Muscat today', '2026-12-23T18:00:00+04:00', '2026-12-28T18:00:00+04:00', { city: 'Muscat' });
    expect(orderEvents([yesterday, muscat], 'new', NOW)).toEqual({ items: [muscat, yesterday], runningFrom: 1 });
  });
  it('sorts by start date on request, drops nothing and leaves its input alone', () => {
    const input = [...FEED, { title: 'No date' }];
    const byStart = orderEvents(input, 'start', NOW);
    expect(titles(byStart)).toEqual(['Long course', 'Began yesterday', 'This morning', 'This evening', 'New Year', 'No date']);
    expect(byStart.runningFrom).toBe(-1);
    expect(orderEvents(input, 'new', NOW).items).toHaveLength(input.length);
    expect(input.slice(0, 5)).toEqual(FEED);
    expect(orderEvents([newYear], 'new', NOW).runningFrom).toBe(-1);
    expect(orderEvents(undefined).items).toEqual([]);
  });
  it('is a saved setting: new first unless chosen otherwise, and part of the backup', () => {
    expect([eventOrder(), eventOrder(DEFAULT_SETTINGS.upAhead), eventOrder({ eventOrder: 'toString' })]).toEqual(['new', 'new', 'new']);
    expect(eventOrder({ eventOrder: 'start' })).toBe('start');
    const backup = value => createSettingsBackup({ upAhead: { eventOrder: value } }).settings.upAhead;
    expect(backup('start')).toEqual({ eventOrder: 'start' });
    expect(backup('random')).toBeUndefined();
  });
});
