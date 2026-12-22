import React from 'react';
import { useSwipeAction } from '../../hooks/useSwipeAction.js';
import PlanButton from './PlanButton.jsx';
import { defaultPlanDay, usePlanActions } from './planActions.js';
import { sanitizeHtmlText } from '../../utils/htmlText.js';
import './planner.css';

export function PlanMenuButton({ item }) {
  const actions = usePlanActions();
  if (!actions) return null;
  return <button type="button" className="nw-icon-btn" aria-label={`More choices for ${sanitizeHtmlText(item.title)}`} title="Choose a day or dismiss"
    onClick={() => actions.openMenu(item)}>⋯</button>;
}

// Wraps any idea card with the same gestures: swipe right to plan, long press
// for more choices. The footer shows both actions as buttons.
export default function PlannableCard({ item, onAddToPlan, className = '', footer = true, footerStart = null, children, ...rest }) {
  const actions = usePlanActions();
  const canPlan = Boolean(item && onAddToPlan);
  const planned = canPlan && actions?.isPlanned(item);
  const handlers = useSwipeAction({
    onSwipeRight: !canPlan || planned ? undefined : () => {
      const day = defaultPlanDay(item);
      if (day) onAddToPlan(item, day);
      else actions?.openMenu(item);
    },
    onLongPress: canPlan && actions ? () => actions.openMenu(item) : undefined,
  });
  return (
    <div className="nw-swipe" {...rest}>
      <span className="nw-swipe__hint nw-swipe__hint--right" aria-hidden="true">+ Plan</span>
      <div className={`nw-swipe-card ${className}`} {...handlers}>
        {children}
        {footer && canPlan && <div className="nw-card-actions">
          {footerStart}
          <PlanButton item={item} onAddToPlan={onAddToPlan} />
          <PlanMenuButton item={item} />
        </div>}
      </div>
    </div>
  );
}
