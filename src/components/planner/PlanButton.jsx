import React, { useState } from 'react';
import { defaultPlanDay, usePlanActions } from './planActions.js';
import './planner.css';

// The one "+ Plan" button used on every card. When the item has no usable date
// it opens the day chooser instead of guessing; "anyDay" cards such as retail
// prices plan for today. "guard" returns a message when the item may no longer
// be saved. With "onError" the page shows failures itself.
export default function PlanButton({ item, onAddToPlan, label = '+ Plan', savedLabel = '✓ Saved', anyDay = false, guard, onError }) {
  const actions = usePlanActions();
  const [savedHere, setSavedHere] = useState(false);
  const [failure, setFailure] = useState('');
  const planned = actions ? actions.isPlanned(item) : savedHere;
  const fail = (short, message) => { if (onError) onError(message); else setFailure(short); };

  const save = async () => {
    const blocked = guard?.();
    if (blocked) { fail('Expired', blocked); return; }
    const day = defaultPlanDay(item);
    if (!day && !anyDay && actions) { actions.openMenu(item); return; }
    const date = day || item.eventDateKey || item.date || item.releaseDate;
    let result;
    try { result = await (date ? onAddToPlan(item, date) : onAddToPlan(item)); } catch { /* Reported below. */ }
    if (result?.ok === true) {
      setFailure(''); setSavedHere(true); onError?.(null);
    } else fail(result?.reason === 'duplicate' ? 'Already saved' : 'Save failed', 'This could not be saved. Please try again.');
  };

  return (
    <button type="button" className="ua-cal-btn nw-plan-btn" disabled={planned} onClick={save}>
      {planned ? savedLabel : failure || label}
    </button>
  );
}
