import React, { useId, useState } from 'react';
import '../planner/planner.css';

export default function LocationChips({ label, locations, onRemove, onAdd, children }) {
  const inputId = useId();
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState('');
  const submit = event => {
    event.preventDefault();
    if (!value.trim()) return;
    onAdd(value.trim());
    setValue('');
    setAdding(false);
  };
  return (
    <div className="nw-chips" role="group" aria-label={label}>
      <span className="nw-chips__label">{label}</span>
      {locations.map(location => <span key={location} className="nw-chip">
        {location}
        {locations.length > 1 && <button type="button" aria-label={`Remove ${location}`} onClick={() => onRemove(location)}>✕</button>}
      </span>)}
      {adding ? <form className="nw-chips__form" onSubmit={submit}>
        <label className="nw-visually-hidden" htmlFor={inputId}>City name</label>
        <input id={inputId} autoFocus value={value} maxLength={60} placeholder="City name" onChange={event => setValue(event.target.value)} />
        <button type="submit" className="nw-btn" disabled={!value.trim()}>Add</button>
        <button type="button" className="nw-btn" onClick={() => { setAdding(false); setValue(''); }}>Cancel</button>
      </form> : <button type="button" className="nw-btn" onClick={() => setAdding(true)}>+ Add city</button>}
      {children}
    </div>
  );
}
