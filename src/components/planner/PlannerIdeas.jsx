import React, { useMemo, useState } from 'react';
import CardPicture from '../up-ahead/CardPicture.jsx';
import PlannableCard from './PlannableCard.jsx';
import { filterPlannerIdeas } from '../../services/plannerIdeas.js';
import { plannerDayName } from '../../services/plannerWeek.js';
import { sanitizeHtmlText } from '../../utils/htmlText.js';

const PAGE = 10;

// "side" is the narrow panel beside the PC week; otherwise the list has a tab
// of its own and shows a heading for each day.
export default function PlannerIdeas({ items = [], onPlan, filter, onFilter, side = false, draggable = false, onDragStart, onDragEnd }) {
  const [limit, setLimit] = useState(PAGE);
  const shown = useMemo(() => filterPlannerIdeas(items, filter), [items, filter]);
  const choose = change => { setLimit(PAGE); onFilter({ type: shown.type, day: shown.day, ...change }); };
  const visible = shown.items.slice(0, limit);
  return (
    <section className={`nw-ideas planner-suggestions${side ? ' nw-ideas--side' : ''}`} aria-labelledby="planner-suggestions-title">
      <h2 id="planner-suggestions-title">Ideas from Up Ahead <span>({shown.items.length})</span></h2>
      {items.length === 0 ? <p className="nw-hint">No ideas right now. New ones appear when Up Ahead has dated items for the next 7 days.</p> : <>
        <p className="nw-hint">{draggable ? 'Drag an idea onto a day, or use its buttons.' : 'Swipe right to plan. Press and hold for more choices.'}</p>
        <div className="nw-ideas__filters">
          <div className="nw-choice-row" role="group" aria-label="Type of idea">
            {[{ id: 'all', label: 'All', count: items.length }, ...shown.types].map(row => (
              <button type="button" className="nw-choice" key={row.id} aria-pressed={shown.type === row.id} onClick={() => choose({ type: row.id })}>{row.label} <span>{row.count}</span></button>
            ))}
          </div>
          <label>Day <select aria-label="Day" value={shown.day} onChange={event => choose({ day: event.target.value })}>
            <option value="all">Any day</option>
            {shown.days.map(day => <option key={day} value={day}>{plannerDayName(day)}</option>)}
          </select></label>
        </div>
        {shown.items.length === 0 && <div className="nw-empty">
          <p>No ideas of this type on this day.</p>
          <button type="button" className="nw-btn" onClick={() => choose({ type: 'all', day: 'all' })}>Show all ideas</button>
        </div>}
      </>}
      <div className="nw-ideas__list">
        {visible.map((item, index) => {
          const day = plannerDayName(item.planDate);
          const place = item.venue || item.locationCanonical || item.city;
          return <React.Fragment key={item.occurrenceKey || item.hiddenKey || item.id}>
            {!side && item.planDate !== visible[index - 1]?.planDate && <h3 className="nw-ideas__day">{day}</h3>}
            <PlannableCard item={item} onAddToPlan={onPlan} className="nw-idea"
              draggable={draggable} onDragStart={event => onDragStart?.(event, { kind: 'idea', item })} onDragEnd={onDragEnd}>
              <div className="nw-idea__head">
                <div>
                  <strong className="nw-idea__title">{sanitizeHtmlText(item.title)}</strong>
                  <p>{(side ? [day, place] : [place]).filter(Boolean).join(' · ')}</p>
                </div>
                <CardPicture src={item.imageUrl || item.posterUrl} />
              </div>
            </PlannableCard>
          </React.Fragment>;
        })}
      </div>
      {shown.items.length > limit && <button type="button" className="nw-btn nw-btn--block" onClick={() => setLimit(value => value + PAGE)}>Show more ideas ({shown.items.length - limit})</button>}
      {limit > PAGE && <button type="button" className="nw-btn nw-btn--block" onClick={() => setLimit(PAGE)}>Show fewer</button>}
    </section>
  );
}
