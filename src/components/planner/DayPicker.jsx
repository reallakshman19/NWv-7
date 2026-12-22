import React, { useId, useState } from 'react';
import { isCalendarDateKey } from '../../utils/dateKey.js';
import { nextPlannerDays, plannerDayName, plannerDayParts } from '../../services/plannerWeek.js';

export default function DayPicker({ onPick, current, label = 'Choose a day' }) {
  const inputId = useId();
  const [other, setOther] = useState('');
  const days = nextPlannerDays();
  return (
    <div className="nw-days" role="group" aria-label={label}>
      <div className="nw-days__row">
        {days.map(day => {
          const parts = plannerDayParts(day);
          return <button type="button" key={day} disabled={day === current} onClick={() => onPick(day)}
            aria-label={`${plannerDayName(day)}${day === current ? ', current day' : ''}`}>
            <span>{day === days[0] ? 'Today' : parts.weekday}</span><strong>{parts.day}</strong><span>{parts.month}</span>
          </button>;
        })}
      </div>
      <form className="nw-days__other" onSubmit={event => { event.preventDefault(); if (isCalendarDateKey(other)) onPick(other); }}>
        <label htmlFor={inputId}>Another date</label>
        <input id={inputId} type="date" value={other} min={days[0]} onChange={event => setOther(event.target.value)} />
        <button type="submit" className="nw-btn" disabled={!isCalendarDateKey(other) || other < days[0]}>Use date</button>
      </form>
    </div>
  );
}
