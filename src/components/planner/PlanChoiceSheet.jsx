import React from 'react';
import PlannerSheet from './PlannerSheet.jsx';
import DayPicker from './DayPicker.jsx';
import { sanitizeHtmlText } from '../../utils/htmlText.js';
import { downloadCalendarEvent, REMINDER_TEXT } from '../../utils/calendar.js';

// The menu behind a long press and behind the "more" button on an idea card.
export default function PlanChoiceSheet({ item, onPickDay, onDismiss, onClose }) {
  const link = item.link || item.url;
  const title = sanitizeHtmlText(item.title);
  const run = action => () => { action(); onClose(); };
  return (
    <PlannerSheet title="Plan this" onClose={onClose}>
      <p className="nw-sheet__subject">{title}</p>
      <h3>Choose a day</h3>
      <DayPicker onPick={day => { onPickDay(item, day); onClose(); }} />
      <div className="nw-sheet__actions">
        <button type="button" className="nw-btn" onClick={run(() => downloadCalendarEvent(item))}>Add to calendar app</button>
        {link && <a className="nw-btn" href={link} target="_blank" rel="noopener noreferrer" onClick={onClose}>Open source ↗</a>}
        {link && typeof navigator !== 'undefined' && navigator.share && <button type="button" className="nw-btn"
          onClick={run(() => { navigator.share({ title, url: link }).catch(() => {}); })}>Share</button>}
        {onDismiss && <button type="button" className="nw-btn nw-btn--danger" onClick={run(() => onDismiss(item))}>Not interested</button>}
      </div>
      <p className="nw-reminder-note">Add to calendar app: {REMINDER_TEXT}.</p>
    </PlannerSheet>
  );
}
