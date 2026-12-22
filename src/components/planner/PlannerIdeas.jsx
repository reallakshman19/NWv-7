import React, { useMemo, useState } from 'react';
import PlannableCard from './PlannableCard.jsx';
import { plannerDayName } from '../../services/plannerWeek.js';
import { sanitizeHtmlText } from '../../utils/htmlText.js';

const PAGE = 5;

export default function PlannerIdeas({ items = [], onPlan, day, draggable = false, onDragStart, onDragEnd }) {
  const [limit, setLimit] = useState(PAGE);
  // Ideas for the day being viewed come first; the rest stay in date order.
  const ordered = useMemo(() => (day
    ? [...items.filter(item => item.planDate === day), ...items.filter(item => item.planDate !== day)] : items), [items, day]);
  return (
    <section className="nw-ideas planner-suggestions" aria-labelledby="planner-suggestions-title">
      <h2 id="planner-suggestions-title">Ideas from Up Ahead <span>({items.length})</span></h2>
      {items.length === 0 ? <p className="nw-hint">No ideas right now. New ones appear when Up Ahead has dated items for the next 7 days.</p>
        : <p className="nw-hint">{draggable ? 'Drag an idea onto a day, or use its buttons.' : 'Swipe right to plan. Press and hold for more choices.'}</p>}
      <div className="nw-ideas__list">
        {ordered.slice(0, limit).map(item => (
          <PlannableCard key={item.occurrenceKey || item.hiddenKey || item.id} item={item} onAddToPlan={onPlan} className="nw-idea"
            draggable={draggable} onDragStart={event => onDragStart?.(event, { kind: 'idea', item })} onDragEnd={onDragEnd}>
            <strong className="nw-idea__title">{sanitizeHtmlText(item.title)}</strong>
            <p>{[plannerDayName(item.planDate), item.venue || item.locationCanonical || item.city].filter(Boolean).join(' · ')}</p>
          </PlannableCard>
        ))}
      </div>
      {ordered.length > limit && <button type="button" className="nw-btn nw-btn--block" onClick={() => setLimit(value => value + 10)}>Show more ideas ({ordered.length - limit})</button>}
      {limit > PAGE && <button type="button" className="nw-btn nw-btn--block" onClick={() => setLimit(PAGE)}>Show fewer</button>}
    </section>
  );
}
