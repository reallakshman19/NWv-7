import React, { useState } from 'react';
import PlannerSheet from '../planner/PlannerSheet.jsx';
import { EXTRA_OFFER_CITIES } from '../../services/offerPlaces.js';
import { UP_AHEAD_CITIES, findPlace } from '../../services/upAheadPlaces.js';
import { UP_AHEAD_TABS, mainPlaces, ownPlaces, placeCoverage, tabPlaces, togglePlace, withPlaces } from '../../services/upAheadTabPlaces.js';
import '../planner/planner.css';

const nameOf = value => findPlace(value)?.name || value;

function CitySheet({ tab, upAhead, onChange, onClose }) {
  const [query, setQuery] = useState('');
  const label = UP_AHEAD_TABS[tab]?.label;
  const own = ownPlaces(upAhead, tab);
  const main = mainPlaces(upAhead);
  const chosen = own || main;
  const picking = !tab || own;
  const words = query.trim().toLowerCase();
  const extra = tab === 'offers' ? EXTRA_OFFER_CITIES.map(row => ({ key: row.city, name: row.city, state: 'UAE', aliases: row.aliases })) : [];
  // An older saved place outside the list stays visible, so it can be removed.
  const others = chosen.filter(value => !findPlace(value) && !extra.some(row => row.name === value)).map(value => ({ key: value, name: value, state: 'Added by you', aliases: [] }));
  const rows = [...others, ...UP_AHEAD_CITIES, ...extra]
    .filter(row => !words || [row.name, row.state, ...row.aliases].some(value => value.toLowerCase().includes(words)));
  const isChosen = row => chosen.some(value => nameOf(value) === row.name);
  return <PlannerSheet title={label ? `Cities for ${label}` : 'Your main cities'} onClose={onClose}>
    {tab && <div className="nw-place-mode" role="group" aria-label={`Cities for ${label}`}>
      <button type="button" className="nw-btn" aria-pressed={!own} onClick={() => onChange(withPlaces(upAhead, tab, null))}>Use my main cities</button>
      <button type="button" className="nw-btn" aria-pressed={Boolean(own)} onClick={() => !own && onChange(withPlaces(upAhead, tab, main))}>Choose for {label} only</button>
    </div>}
    {!picking ? <p>{label} follows your main cities: {main.map(nameOf).join(', ')}. Change them on the Suggested tab.</p> : <>
      <label className="nw-place-search">Find a city or state
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Mumbai, Kerala…" /></label>
      <ul className="nw-place-list">
        {rows.map(row => <li key={row.key}><label>
          <input type="checkbox" checked={isChosen(row)} disabled={isChosen(row) && chosen.length === 1}
            onChange={() => onChange(withPlaces(upAhead, tab, togglePlace(chosen, row.name)))} />
          <span>{row.name}<small>{row.state}</small></span>
          <small>{placeCoverage(tab, row.name)}</small></label></li>)}
      </ul>
      {!rows.length && <p>No listed city matches “{query}”.</p>}
      <p className="nw-place-note">{tab === 'offers' ? 'Online prices cover all of India. Mall links open the mall’s own page; dated in-store offers are read for Muscat only.'
        : 'Full cities are searched directly. Basic cities share a search with others in their state, so expect fewer items.'}</p>
    </>}
  </PlannerSheet>;
}

/** The cities a tab uses, with one button to change them. */
export default function PlaceBar({ tab = null, upAhead, onChange, children }) {
  const [open, setOpen] = useState(false);
  const label = UP_AHEAD_TABS[tab]?.label;
  const places = tabPlaces(upAhead, tab);
  const without = tab ? places.filter(name => /^No /.test(placeCoverage(tab, name))) : [];
  return <div className="nw-chips" role="group" aria-label={label ? `Cities for ${label}` : 'Your main cities'}>
    <span className="nw-chips__label">{!tab ? 'Your main cities' : ownPlaces(upAhead, tab) ? `For ${label} only` : 'Your main cities'}</span>
    {places.map(name => <span key={name} className="nw-chip">{nameOf(name)}</span>)}
    <button type="button" className="nw-btn" onClick={() => setOpen(true)}>Change cities</button>
    {children}
    {without.length > 0 && <small className="nw-chips__note">{placeCoverage(tab, without[0])}: {without.map(nameOf).join(', ')}</small>}
    {open && <CitySheet tab={tab} upAhead={upAhead} onChange={onChange} onClose={() => setOpen(false)} />}
  </div>;
}
