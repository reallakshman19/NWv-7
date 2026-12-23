import React, { Fragment, useState } from 'react';
import { upAheadWindowDays } from '../../services/upAheadHorizon.js';

// "Now" shows the period that suits the tab; "Later" shows what is already
// announced beyond it, so nothing stored on the device stays out of sight.
export default function HorizonSection({ category, items = [], later = [], beyond = 0, children }) {
  const [showLater, setShowLater] = useState(false);
  const days = upAheadWindowDays(category);
  const choices = [
    { later: false, label: `Next ${days.now} days`, count: items.length },
    { later: true, label: 'Later', count: later.length },
  ];
  return <>
    <div className="ua-horizon" role="group" aria-label="Period">
      {choices.map(choice => <button key={choice.label} type="button" className="ua-toggle-btn" aria-pressed={showLater === choice.later}
        onClick={() => setShowLater(choice.later)}>{choice.label} <span className="ua-horizon__count">{choice.count}</span></button>)}
    </div>
    {showLater && !later.length
      ? <div className="modern-card empty-state"><p>Nothing announced after the next {days.now} days yet.</p></div>
      : <Fragment key={showLater ? 'later' : 'now'}>{children(showLater ? later : items)}</Fragment>}
    {showLater && beyond > 0 && <p className="ua-source-context">
      {beyond} more {beyond === 1 ? 'is' : 'are'} over {days.later} days away and will appear here closer to the date.</p>}
  </>;
}
