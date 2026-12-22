import { addCalendarDays, isCalendarDateKey, toLocalDateKey } from '../utils/dateKey.js';

const format = (dateKey, options) => new Date(`${dateKey}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });

export function plannerDayName(dateKey, today = toLocalDateKey(new Date())) {
  if (!isCalendarDateKey(dateKey)) return 'No date';
  if (dateKey === today) return 'Today';
  if (dateKey === addCalendarDays(today, 1)) return 'Tomorrow';
  return format(dateKey, { weekday: 'short', day: 'numeric', month: 'short', ...(dateKey.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) });
}

// The same name inside a sentence: "Moved to tomorrow", "Moved to Thu 24 Dec".
export function plannerDayInText(dateKey, today) {
  return plannerDayName(dateKey, today).replace(/^To(?=day$|morrow$)/, 'to');
}

export function plannerDayParts(dateKey) {
  return { weekday: format(dateKey, { weekday: 'short' }), day: format(dateKey, { day: 'numeric' }), month: format(dateKey, { month: 'short' }) };
}

export function nextPlannerDays(count = 7, today = toLocalDateKey(new Date())) {
  return Array.from({ length: count }, (_, i) => addCalendarDays(today, i));
}

// Split saved groups into the visible week, later days, undated items and
// history. Every saved item appears in exactly one of these unless the week
// has been paged forward, when the days before it are counted in "before".
export function getPlannerWeek(groups = [], { today = toLocalDateKey(new Date()), weekStart = today } = {}) {
  const start = weekStart < today ? today : weekStart;
  const end = addCalendarDays(start, 6);
  const byDate = new Map(groups.map(group => [group.dateKey, group]));
  const dated = groups.filter(group => isCalendarDateKey(group.dateKey));
  const days = Array.from({ length: 7 }, (_, i) => {
    const dateKey = addCalendarDays(start, i);
    return { dateKey, isToday: dateKey === today, items: byDate.get(dateKey)?.items || [] };
  });
  const later = dated.filter(group => group.dateKey > end);
  return {
    today,
    weekStart: start,
    weekEnd: end,
    days,
    before: dated.filter(group => group.dateKey >= today && group.dateKey < start),
    later,
    undated: groups.filter(group => !isCalendarDateKey(group.dateKey)),
    history: dated.filter(group => group.dateKey < today).reverse(),
    // Open on today when it has something, otherwise on the next busy day.
    firstDay: (days[0].items.length ? days[0] : days.find(day => day.items.length) || days[0]).dateKey,
  };
}
