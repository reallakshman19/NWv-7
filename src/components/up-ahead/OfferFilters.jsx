import React, { useId, useState } from 'react';
import { OFFER_CATEGORIES, OFFER_TYPES } from '../../utils/offerCategories.js';
import { ALL_OFFERS, AREA_MAX, UNPRICED_TYPES, mallLinks, offerLinks } from '../../services/offerFilters.js';
import { AIRLINE_GROUPS, suspensionNote } from '../../services/airlines.js';
import { findAreas, offerAreaNames } from '../../services/offerPlaces.js';
import '../planner/planner.css';

const CATEGORY_TYPES = ['stores', 'style'];
const options = rows => rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>);

/** Rows by group, in a fixed order. Airlines have their own groups; everything else has a type. */
function grouped(links) {
  const rows = group => links.filter(link => (link.group || link.type) === group);
  const { travel: _travel, ...shops } = OFFER_TYPES;
  return [...Object.entries(shops), ...Object.entries(AIRLINE_GROUPS), ['travel', 'Travel sites']]
    .map(([id, label]) => ({ id, label, rows: rows(id) })).filter(group => group.rows.length);
}

function AreaField({ value, locations, onChange }) {
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(value);
  // "Clear filters" empties the field too.
  if (saved !== value) { setSaved(value); setDraft(value); }
  const id = useId();
  const names = offerAreaNames(locations);
  const save = next => next.trim() !== value && onChange(next.trim());
  const found = findAreas(draft, locations).map(area => area.name);
  return <div className="ua-offer-area">
    <label>Area or postal code
      <input type="text" list={id} value={draft} maxLength={AREA_MAX} autoComplete="off" placeholder="Seeb, 600026…"
        onChange={event => { setDraft(event.target.value); if (!event.target.value || names.includes(event.target.value)) save(event.target.value); }}
        onKeyDown={event => { if (event.key === 'Enter') save(draft); }} onBlur={() => save(draft)} /></label>
    <datalist id={id}>{names.map(name => <option key={name} value={name} />)}</datalist>
    {draft.trim() && <small role="status">{found.length ? `Closest to ${found.slice(0, 3).join(' and ')} first.` : 'No listed area matches. Every mall is shown.'}</small>}
  </div>;
}

export default function OfferFilters({ filters, locations, channel = 'online', onChange }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const inStore = channel === 'offline';
  // Shops have offers in store; food and airlines have none there.
  const types = Object.entries(OFFER_TYPES).filter(([id]) => !inStore || !UNPRICED_TYPES.includes(id));
  const stores = offerLinks({ type: filters.type }, locations).filter(link => !inStore || !UNPRICED_TYPES.includes(link.type));
  const malls = mallLinks({ type: filters.type }, locations);
  const set = change => onChange({ ...filters, ...change });
  const active = Object.keys(ALL_OFFERS).filter(key => (filters[key] ?? ALL_OFFERS[key]) !== ALL_OFFERS[key]).length;
  // A saved shop that does not serve the chosen cities stays visible, so it can be cleared.
  const known = filters.store === 'all' || [...stores, ...malls].some(link => link.id === filters.store);
  // A phone shows one button, as on the other tabs, so the first offers are on the first screen.
  return <><button type="button" className="nw-btn ua-filter-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
    {open ? 'Hide filters' : active ? `Filters: ${active} on` : 'Filters'}</button>
  <div id={id} className={`ua-offer-filters ua-tab-filters${open ? ' is-open' : ''}`} role="group" aria-label="Filter offers">
    <div className="ua-offer-types">
      {[['all', 'All types'], ...types].map(([id, label]) =>
        <button key={id} type="button" className="nw-btn" aria-pressed={filters.type === id}
          onClick={() => set({ type: id, store: 'all', category: 'all' })}>{label}</button>)}
    </div>
    <label>{filters.type === 'travel' ? 'Airline or site' : 'Store'}
      <select value={filters.store} onChange={event => set({ store: event.target.value })}>
        <option value="all">All</option>
        {!known && <option value={filters.store}>Not in your cities</option>}
        {malls.length > 0 && <optgroup label="Malls">{options(malls)}</optgroup>}
        {grouped(stores).map(group => <optgroup key={group.id} label={group.label}>{options(group.rows)}</optgroup>)}
      </select></label>
    {!inStore && (filters.type === 'all' || CATEGORY_TYPES.includes(filters.type)) && <label>Category
      <select value={filters.category} onChange={event => set({ category: event.target.value })}>
        <option value="all">All</option>
        {Object.entries(OFFER_CATEGORIES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>}
    {malls.length > 0 && offerAreaNames(locations).length > 0 &&
      <AreaField value={filters.area || ''} locations={locations} onChange={area => set({ area })} />}
    {active > 0 && <button type="button" className="nw-btn" onClick={() => onChange({ ...ALL_OFFERS })}>Clear filters</button>}
  </div></>;
}

function LinkList({ rows, now }) {
  const linked = rows.filter(row => row.url);
  const unlinked = rows.filter(row => !row.url);
  const notes = rows.map(row => [row, suspensionNote(row, now)]).filter(([, note]) => note);
  return <>
    <ul>{linked.map(row => <li key={row.id}><a className="nw-btn" href={row.url} target="_blank" rel="noopener noreferrer">{row.name}{row.near && <small> · {row.near}</small>} ↗</a></li>)}</ul>
    {notes.map(([row, note]) => <p key={row.id} className="ua-offer-warning"><strong>{row.name}:</strong> {note}</p>)}
    {unlinked.length > 0 && <p>Also flying here, no offers page found: {unlinked.map(row => row.name).join(', ')}.</p>}
  </>;
}

export function OfferDirectory({ filters, locations, channel = 'online', now }) {
  const inStore = channel === 'offline' && filters.type !== 'travel';
  const links = offerLinks(filters, locations).filter(link => !inStore || link.type !== 'travel')
    .map(link => inStore && link.storeUrl ? { ...link, url: link.storeUrl } : link);
  const malls = mallLinks(filters, locations);
  if (!links.length && !malls.length) return null;
  const mallCities = [...new Set(malls.map(mall => mall.city))];
  const mallSection = malls.length > 0 && <div key="malls"><h4>Malls</h4>
    {mallCities.map(city => <React.Fragment key={city}>{mallCities.length > 1 && <h5>{city}</h5>}
      <LinkList rows={malls.filter(mall => mall.city === city)} now={now} /></React.Fragment>)}</div>;
  return <section className="ua-offer-directory" aria-label="Official offer pages">
    <h3>Official offer pages</h3>
    <p>{UNPRICED_TYPES.includes(filters.type) ? `No verified ${filters.type === 'food' ? 'food offers' : 'air fares'} feed is available yet, so no prices are shown. ` : 'Links, not verified offers. '}
      Check dates, stock and terms on the page.</p>
    {inStore && mallSection}
    {grouped(links).map(({ id, label, rows }) => id === 'international' && filters.type !== 'travel'
      ? <details key={id}><summary>{label} ({rows.length})</summary><LinkList rows={rows} now={now} /></details>
      : <div key={id}><h4>{label}</h4><LinkList rows={rows} now={now} /></div>)}
    {!inStore && mallSection}
  </section>;
}
