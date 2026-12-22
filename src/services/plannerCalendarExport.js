import { withSavedCalendarOccurrence } from '../utils/calendar.js';
import { toLocalDateKey } from '../utils/dateKey.js';
import { getSavedPlanIdentity } from '../utils/plannerStorage.js';

// Use the same identity tuple that Planner uses for local writes. The visible
// date, title, description and link can all change without becoming a new row.
export function toPlannerCalendarInput(item) {
  const raw = item?.raw || item;
  if (!raw) return raw;
  const storageDate = toLocalDateKey(item.storageDateKey) || toLocalDateKey(raw.planDate) ||
    toLocalDateKey(item.dateKey) || toLocalDateKey(raw.eventDateKey);
  if (!storageDate) return raw;
  // A calendar app should update the same entry after the user moves an item,
  // so its identity stays tied to the day on which it was first saved.
  const identityDate = toLocalDateKey(raw.plannerFirstDate) || storageDate;
  return withSavedCalendarOccurrence(withUserSchedule(raw, storageDate), identityDate, getSavedPlanIdentity(raw, storageDate));
}

// A day, time, place or note chosen by the user wins over the publisher's.
function withUserSchedule(raw, storageDate) {
  const next = { ...raw };
  if (raw.plannerPlace) next.location = raw.plannerPlace;
  if (raw.note) next.description = [raw.note, raw.description || raw.summary].filter(Boolean).join('\n\n');
  if (!raw.plannerTime && !raw.plannerDayChosen) return next;
  for (const field of ['startDate', 'startTime', 'dateTime', 'datetime', 'endDate', 'endTime', 'eventStartAt', 'eventEndAt']) delete next[field];
  next.eventDateKey = storageDate;
  next.eventDate = raw.plannerTime ? new Date(`${storageDate}T${raw.plannerTime}:00`).toISOString() : storageDate;
  return next;
}
