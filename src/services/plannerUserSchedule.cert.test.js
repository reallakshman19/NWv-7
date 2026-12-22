import { describe, expect, it } from 'vitest';
import { flattenPlannerData } from './plannerEvidence.js';
import { getPlannerViewModel } from './plannerViewModel.js';
import { toPlannerCalendarInput } from './plannerCalendarExport.js';
import { buildCalendarEvent } from '../utils/calendar.js';

const base = { title: 'Concert', id: 'c1', savedPlanId: 'c1', category: 'events', venue: 'Music Academy', locationCanonical: 'chennai',
  eventDateKey: '2026-12-24', eventDate: '2026-12-24', eventStartAt: '2026-12-24T13:00:00Z', datePrecision: 'time' };
const ics = (date, item) => buildCalendarEvent(toPlannerCalendarInput({ raw: item, storageDateKey: date }));
const field = (text, name) => text.match(new RegExp(`^${name}[^:]*:(.*)$`, 'm'))?.[1].trim();

describe('A saved item follows the user, then the publisher', () => {
  it('shows the local start time on the listed day only', () => {
    expect(flattenPlannerData({ '2026-12-24': [base] })[0]).toMatchObject({ time: '18:30', place: 'Music Academy', done: false });
    expect(flattenPlannerData({ '2026-12-26': [{ ...base, planDate: '2026-12-26' }] })[0].time).toBe('');
    expect(flattenPlannerData({ '2026-12-24': [{ ...base, plannerTime: '20:00', plannerPlace: 'Gate 2', plannerDoneAt: 'x' }] })[0])
      .toMatchObject({ time: '20:00', place: 'Gate 2', done: true });
  });

  it('sorts a day by time, and finds items by note or place', () => {
    const plan = { '2026-12-24': [{ title: 'Any time', id: 'a' }, { title: 'Late', id: 'b', plannerTime: '19:00' }, { title: 'Early', id: 'c', plannerTime: '09:00', note: 'take keys' }] };
    const now = Date.UTC(2026, 11, 22, 8);
    const titles = options => getPlannerViewModel(plan, options, { now }).filteredItems.map(item => item.title);
    expect(titles({})).toEqual(['Early', 'Late', 'Any time']);
    expect(titles({ query: 'keys' })).toEqual(['Early']);
  });

  it('counts exactly seven days as the next 7 days', () => {
    const plan = { '2026-12-22': [{ title: 'first', id: '1' }], '2026-12-28': [{ title: 'seventh', id: '7' }], '2026-12-29': [{ title: 'eighth', id: '8' }] };
    const view = getPlannerViewModel(plan, { dateWindow: 'next7' }, { now: new Date(2026, 11, 22, 12).getTime() });
    expect(view.filteredItems.map(item => item.title)).toEqual(['first', 'seventh']);
  });

  it('exports the chosen day, time, place and note, and keeps the calendar entry the same after a move', () => {
    const original = ics('2026-12-24', base);
    const moved = ics('2026-12-26', { ...base, planDate: '2026-12-26', plannerDayChosen: true, plannerFirstDate: '2026-12-24', plannerPlace: 'Gate 2', note: 'Take tickets' });
    expect(field(moved, 'UID')).toBe(field(original, 'UID'));
    expect(field(moved, 'DTSTART')).toBe('20261226');
    expect(field(moved, 'LOCATION')).toBe('Gate 2');
    expect(field(moved, 'DESCRIPTION')).toContain('Take tickets');
    expect(field(ics('2026-12-24', { ...base, plannerTime: '20:15' }), 'DTSTART')).toMatch(/^202612\d\dT\d{4}00Z?$/);
  });
});
