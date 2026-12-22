import { describe, expect, it } from 'vitest';
import { getPlannerWeek, nextPlannerDays, plannerDayInText, plannerDayName, plannerDayParts } from './plannerWeek.js';

const today = '2026-12-22';
const group = (dateKey, ...items) => ({ dateKey, items: items.map(title => ({ title })) });
const groups = [group('2026-12-20', 'old'), group('2026-12-21', 'yesterday'), group('2026-12-25', 'xmas'),
  group('2026-12-28', 'seventh day'), group('2026-12-29', 'next week'), group('undated', 'someday')];

describe('Planner week', () => {
  it('shows today and the six days after it, across a month and year end', () => {
    expect(nextPlannerDays(7, '2026-12-29')).toEqual(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']);
    const week = getPlannerWeek(groups, { today });
    expect(week.days.map(day => day.dateKey)).toEqual(nextPlannerDays(7, today));
    expect(week.days.filter(day => day.isToday)).toHaveLength(1);
  });

  it('puts every saved item in exactly one place', () => {
    for (const weekStart of [today, '2026-12-29', '2027-02-01']) {
      const week = getPlannerWeek(groups, { today, weekStart });
      const shown = [...week.days, ...week.before, ...week.later, ...week.undated, ...week.history].flatMap(entry => entry.items.map(item => item.title));
      expect(shown.sort()).toEqual(groups.flatMap(entry => entry.items.map(item => item.title)).sort());
    }
  });

  it('opens on the next busy day and lists history newest first', () => {
    const week = getPlannerWeek(groups, { today });
    expect(week.firstDay).toBe('2026-12-25');
    expect(week.history.map(entry => entry.dateKey)).toEqual(['2026-12-21', '2026-12-20']);
    expect(getPlannerWeek([], { today }).firstDay).toBe(today);
  });

  it('never starts the week in the past', () => {
    expect(getPlannerWeek(groups, { today, weekStart: '2026-12-01' }).weekStart).toBe(today);
  });

  it('names days plainly', () => {
    expect(plannerDayName(today, today)).toBe('Today');
    expect(plannerDayInText('2026-12-23', today)).toBe('tomorrow');
    expect(plannerDayName('2027-01-02', today)).toMatch(/2 Jan 2027/);
    expect(plannerDayName('undated', today)).toBe('No date');
    expect(plannerDayParts('2026-12-24')).toEqual({ weekday: 'Thu', day: '24', month: 'Dec' });
  });
});
