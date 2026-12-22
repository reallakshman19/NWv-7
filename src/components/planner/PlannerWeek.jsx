import React, { useState } from 'react';
import { addCalendarDays } from '../../utils/dateKey.js';
import { plannerDayName, plannerDayParts } from '../../services/plannerWeek.js';
import './planner.css';

const countLabel = items => `${items.length} item${items.length === 1 ? '' : 's'}`;

export function PlannerWeekNav({ week, onWeekStart }) {
  const atStart = week.weekStart <= week.today;
  const start = plannerDayParts(week.weekStart), end = plannerDayParts(week.weekEnd);
  return (
    <div className="nw-week-nav">
      <button type="button" className="nw-icon-btn" disabled={atStart} aria-label="Previous 7 days" onClick={() => onWeekStart(addCalendarDays(week.weekStart, -7))}>‹</button>
      <h2>{atStart ? 'Next 7 days' : `${start.day} ${start.month} – ${end.day} ${end.month}`}</h2>
      {!atStart && <button type="button" className="nw-btn" onClick={() => onWeekStart(week.today)}>Today</button>}
      <button type="button" className="nw-icon-btn" aria-label="Next 7 days" onClick={() => onWeekStart(addCalendarDays(week.weekStart, 7))}>›</button>
    </div>
  );
}

// Phone: one row of days, then the chosen day's items.
export function PlannerWeekStrip({ week, selectedDay, onSelect }) {
  return (
    <div className="nw-week-strip" role="group" aria-label="Choose a day to view">
      {week.days.map(day => {
        const parts = plannerDayParts(day.dateKey);
        return (
          <button type="button" key={day.dateKey} aria-pressed={day.dateKey === selectedDay} onClick={() => onSelect(day.dateKey)}
            aria-label={`${plannerDayName(day.dateKey, week.today)}, ${countLabel(day.items)}`}>
            <span>{day.isToday ? 'Today' : parts.weekday}</span>
            <strong>{parts.day}</strong>
            <span className="nw-week-strip__count">{day.items.length || '–'}</span>
          </button>
        );
      })}
    </div>
  );
}

export function PlannerDayAgenda({ day, week, renderItem, onAdd, onSelect, isEmpty }) {
  const next = [...week.days, ...week.later].find(entry => entry.dateKey > day.dateKey && entry.items.length);
  return (
    <section className="nw-day" aria-label={`Plan for ${plannerDayName(day.dateKey, week.today)}`}>
      <header className="nw-day__header">
        <h3>{plannerDayName(day.dateKey, week.today)}</h3>
        <button type="button" className="nw-btn" onClick={() => onAdd(day.dateKey)}>+ Add</button>
      </header>
      {day.items.length ? day.items.map(item => renderItem(item, day.dateKey)) : <div className="nw-empty">
        <p>{isEmpty ? 'Your planner is empty. Add your own item, or plan an idea below.' : 'Nothing planned.'}</p>
        {next && <button type="button" className="nw-btn" onClick={() => onSelect(next.dateKey)}>
          Next: {plannerDayName(next.dateKey, week.today)} ({next.items.length})</button>}
      </div>}
    </section>
  );
}

// PC: seven columns. An item or idea can be dropped on any day.
export function PlannerBoard({ week, renderItem, onAdd, onDropDay, dragging }) {
  const [over, setOver] = useState('');
  return (
    <div className={`nw-board${dragging ? ' nw-board--dragging' : ''}`}>
      {week.days.map(day => {
        const parts = plannerDayParts(day.dateKey);
        return (
          <section key={day.dateKey} data-planner-day={day.dateKey} aria-label={`${plannerDayName(day.dateKey, week.today)}, ${countLabel(day.items)}`}
            className={`nw-board__day${day.isToday ? ' nw-board__day--today' : ''}${over === day.dateKey ? ' nw-board__day--over' : ''}`}
            onDragOver={event => { if (!dragging) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; if (over !== day.dateKey) setOver(day.dateKey); }}
            onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(''); }}
            onDrop={event => { if (!dragging) return; event.preventDefault(); setOver(''); onDropDay(day.dateKey); }}>
            <header>
              <h3><span>{day.isToday ? 'Today' : parts.weekday}</span> {parts.day} {parts.month}</h3>
              <button type="button" className="nw-icon-btn" aria-label={`Add an item on ${plannerDayName(day.dateKey, week.today)}`} onClick={() => onAdd(day.dateKey)}>+</button>
            </header>
            {day.items.length ? day.items.map(item => renderItem(item, day.dateKey)) : <p className="nw-board__empty">{dragging ? 'Drop here' : 'Nothing planned'}</p>}
          </section>
        );
      })}
    </div>
  );
}

export function PlannerGroups({ title, groups, renderItem, today, open = false }) {
  if (!groups.length) return null;
  const count = groups.reduce((sum, group) => sum + group.items.length, 0);
  return (
    <details className="nw-more" open={open}>
      <summary>{title} <span>({count})</span></summary>
      {groups.map(group => <section key={group.dateKey} className="nw-day">
        <header className="nw-day__header"><h3>{plannerDayName(group.dateKey, today)}</h3></header>
        {group.items.map(item => renderItem(item, group.dateKey))}
      </section>)}
    </details>
  );
}
