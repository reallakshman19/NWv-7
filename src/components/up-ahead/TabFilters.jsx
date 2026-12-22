import React, { useId, useState } from 'react';
import { TAB_FILTERS } from '../../services/tabFilters.js';
import '../planner/planner.css';

export default function TabFilters({ tab, filters, unstated = {}, periods = false, onChange }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const active = Object.values(filters).filter(value => value !== 'all').length;
  // A phone shows one button, so the list stays near the top of the screen.
  return <><button type="button" className="nw-btn ua-filter-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
    {open ? 'Hide filters' : active ? `Filters: ${active} on` : 'Filters'}</button>
  <div id={id} className={`ua-offer-filters ua-tab-filters${open ? ' is-open' : ''}`} role="group" aria-label="Filters">
    {Object.entries(TAB_FILTERS[tab]).map(([field, { label, options }]) => <label key={field}>{label}
      <select value={filters[field]} onChange={event => onChange({ ...filters, [field]: event.target.value })}>
        <option value="all">All</option>
        {Object.entries(options).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select></label>)}
    {active > 0 && <button type="button" className="nw-btn" onClick={() => onChange({})}>Clear filters</button>}
    {Object.entries(unstated).map(([what, count]) => <small key={what} className="ua-filter-note">
      {count} hidden{periods && ', now and later'}: the source does not state {what}.</small>)}
  </div></>;
}
