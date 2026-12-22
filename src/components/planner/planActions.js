import { createContext, useContext } from 'react';
import { upAheadEventDayKey, upAheadPlannerDayKey } from '../../services/upAheadLifecycle.js';

// Supplied by a page: { isPlanned(item), openMenu(item) }.
export const PlanActionsContext = createContext(null);
export const usePlanActions = () => useContext(PlanActionsContext);

// The day an item would be planned on, or null when the user must choose:
// the source gave no date, or its date has already passed.
export function defaultPlanDay(item, now = Date.now()) {
  const day = item.planDate || upAheadPlannerDayKey(item, now);
  return day && day >= upAheadEventDayKey(now, item) ? day : null;
}
