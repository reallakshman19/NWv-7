import { describe, expect, it } from 'vitest';
import { buildCalendarEvent, buildCalendarFile } from '../utils/calendar.js';
import { toPlannerCalendarInput } from './plannerCalendarExport.js';

const planDate = '2026-12-06';
const uid = content => content.match(/^UID:(.*)$/m)?.[1];
const raw = Object.freeze({
  title: 'Original notice', description: 'Original description',
  savedPlanId: 'city:event:independent-of-title',
  id: 'publisher-id',
  eventDateKey: planDate, eventDate: planDate,
});
const fromSavedRow = (item, storageDateKey = planDate) => toPlannerCalendarInput({ raw: item, storageDateKey });

describe('calendar UID belongs to the saved Planner occurrence', () => {
  it('persists across single and bulk files and revisions of visible text, source and date', () => {
    const original = buildCalendarEvent(fromSavedRow(raw));
    const revised = buildCalendarFile([fromSavedRow({
      ...raw, title: 'Amended title', description: 'Changed notes',
      link: 'https://example.invalid/revised', location: 'New venue',
      eventDateKey: '2026-12-07', eventDate: '2026-12-07'
    })]);
    expect(uid(original)).toMatch(/^planner-[0-9a-f]{32}@newsnweather\.local$/);
    expect(uid(revised)).toBe(uid(original));
    expect(revised).toContain('SUMMARY:Amended title');
    expect(original).toContain('DTSTART;VALUE=DATE:20261206');
    expect(revised).toContain('DTSTART;VALUE=DATE:20261207');
  });

  it('distinguishes copied display text and a recurring source ID saved into different slots', () => {
    const a = uid(buildCalendarEvent(fromSavedRow(raw)));
    const b = uid(buildCalendarEvent(fromSavedRow({ ...raw, savedPlanId: 'another-saved-item' })));
    const c = uid(buildCalendarEvent(fromSavedRow(raw, '2026-12-09')));
    expect(new Set([a, b, c]).size).toBe(3);
  });

  it('keeps legacy saved rows stable, with no writing or raw identifier disclosure', () => {
    const legacy = Object.freeze({
      id: 'legacy:secret-not-in-ics', title: 'Old item', eventDateKey: planDate,
    });
    const source = fromSavedRow(legacy);
    const first = buildCalendarEvent(source);
    const next = buildCalendarEvent(fromSavedRow({ ...legacy, description: 'A new note' }));
    expect(uid(first)).toBe(uid(next));
    expect(first).not.toContain(legacy.id);
    expect(Object.keys(source)).toEqual(Object.keys(legacy));
    expect(legacy).not.toHaveProperty('savedPlanId');
  });

  it('uses verified times when supplied and does not turn a saved date-only value into UTC midnight', () => {
    expect(buildCalendarEvent(fromSavedRow(raw))).toContain('DTSTART;VALUE=DATE:20261206');
    const timed = buildCalendarEvent(fromSavedRow({
      ...raw, eventStartAt: '2026-12-06T08:30:00+04:00', eventEndAt: '2026-12-06T10:15:00+04:00'
    }));
    expect(timed).toContain('DTSTART:20261206T043000Z');
    expect(timed).toContain('DTEND:20261206T061500Z');
  });

  it('does not change the UID of the generic Up Ahead title-based export', () => {
    const options = { startDate: '2026-12-06T10:30:00Z' };
    const generic = buildCalendarEvent('Original notice', 'Original description', options);
    expect(uid(generic)).not.toMatch(/^planner-/);
    expect(uid(generic)).toBe(uid(buildCalendarEvent('Original notice', 'Original description', options)));
  });
});
