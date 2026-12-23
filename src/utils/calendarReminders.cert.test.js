import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCalendarEvent, buildCalendarFile } from './calendar.js';

describe('calendar reminders', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 23, 12, 0)); });
  afterEach(() => vi.useRealTimers());

  it('reminds one hour before a timed item, inside the event', () => {
    const event = buildCalendarEvent({ title: 'Show; one', eventDate: new Date(2026, 11, 23, 18, 0).toISOString() });
    expect(event).toMatch(/DTEND:.+\nBEGIN:VALARM\nACTION:DISPLAY\nDESCRIPTION:Show\\; one\nTRIGGER:-PT1H\nEND:VALARM\nEND:VEVENT$/);
  });

  it('reminds at 6 pm the evening before an all-day item', () => {
    expect(buildCalendarEvent({ title: 'Fair', eventDateKey: '2026-12-24' })).toContain('TRIGGER:-PT6H');
  });

  it('adds none when the reminder time has passed or the item has no date', () => {
    for (const item of [{ title: 'Soon', eventDate: new Date(2026, 11, 23, 12, 30).toISOString() },
      { title: 'Today', eventDateKey: '2026-12-23' }, { title: 'Undated' }]) {
      expect(buildCalendarEvent(item)).not.toContain('VALARM');
    }
  });

  it('gives each item in one file its own reminder', () => {
    const file = buildCalendarFile([{ title: 'A', eventDateKey: '2026-12-25' }, { title: 'B', eventDateKey: '2026-12-26' }]);
    expect(file.match(/BEGIN:VALARM/g)).toHaveLength(2);
  });
});
