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
  return withSavedCalendarOccurrence(raw, storageDate, getSavedPlanIdentity(raw, storageDate));
}
