import React, { useId, useState } from 'react';
import PlannerSheet from './PlannerSheet.jsx';
import { toLocalDateKey } from '../../utils/dateKey.js';

const isWebLink = value => { try { return ['https:', 'http:'].includes(new URL(value).protocol); } catch { return false; } };

// Add your own item, or edit your own details on any saved item. The title and
// link of an Up Ahead item belong to its source and are shown, not edited.
export default function PlannerItemForm({ item, date, onSave, onClose, heading = item ? 'Edit item' : 'Add to your plan', saveLabel = item ? 'Save changes' : 'Add item', hint }) {
  const id = useId();
  const raw = item?.raw || {};
  const own = !item || raw.type === 'manual';
  const today = toLocalDateKey(new Date());
  const [values, setValues] = useState({
    title: item?.title || '', date: date && date !== 'undated' ? date : item ? '' : today,
    plannerTime: raw.plannerTime || '', plannerPlace: raw.plannerPlace || '', note: typeof raw.note === 'string' ? raw.note : '', link: raw.link || '',
  });
  const [error, setError] = useState('');
  const set = key => event => setValues(previous => ({ ...previous, [key]: event.target.value }));
  const submit = event => {
    event.preventDefault();
    const { title, link, ...rest } = values;
    if (own && !title.trim()) { setError('Enter a title.'); return; }
    if (!item && !values.date) { setError('Choose a day.'); return; }
    if (own && link.trim() && !isWebLink(link.trim())) { setError('The link must start with https:// or http://'); return; }
    const fields = { ...rest, note: rest.note.trim(), plannerPlace: rest.plannerPlace.trim(), ...(own && { title: title.trim(), link: link.trim() }) };
    const result = onSave(item, fields);
    if (result?.ok) onClose(); else setError(result?.error || 'This could not be saved.');
  };
  return (
    <PlannerSheet title={heading} onClose={onClose}>
      {hint && <p className="nw-hint">{hint}</p>}
      <form className="nw-form" onSubmit={submit} noValidate>
        {own ? <label htmlFor={`${id}-title`}>Title
          <input id={`${id}-title`} value={values.title} onChange={set('title')} maxLength={200} required /></label>
          : <p className="nw-sheet__subject">{item.title}</p>}
        <div className="nw-form__row">
          <label htmlFor={`${id}-date`}>Day
            <input id={`${id}-date`} type="date" value={values.date} min={item ? undefined : today} onChange={set('date')} /></label>
          <label htmlFor={`${id}-time`}>Time (optional)
            <input id={`${id}-time`} type="time" value={values.plannerTime} onChange={set('plannerTime')} /></label>
        </div>
        {!own && item.time && !raw.plannerTime && <p className="nw-hint">Listed start: {item.time}. Leave the time empty to keep it.</p>}
        <label htmlFor={`${id}-place`}>Place (optional)
          <input id={`${id}-place`} value={values.plannerPlace} onChange={set('plannerPlace')} maxLength={200} placeholder={own ? '' : item.place} /></label>
        <label htmlFor={`${id}-note`}>Note (optional)
          <textarea id={`${id}-note`} value={values.note} onChange={set('note')} maxLength={2000} rows={3} /></label>
        {own && <label htmlFor={`${id}-link`}>Link (optional)
          <input id={`${id}-link`} type="url" inputMode="url" value={values.link} onChange={set('link')} maxLength={2000} placeholder="https://" /></label>}
        {error && <p className="nw-form__error" role="alert">{error}</p>}
        <div className="nw-sheet__actions">
          <button type="submit" className="nw-btn nw-btn--primary">{saveLabel}</button>
          <button type="button" className="nw-btn" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </PlannerSheet>
  );
}
