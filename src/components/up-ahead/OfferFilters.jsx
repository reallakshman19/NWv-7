import React from 'react';
import { OFFER_CATEGORIES, OFFER_TYPES } from '../../utils/offerCategories.js';
import { ALL_OFFERS, UNPRICED_TYPES, offerLinks } from '../../services/offerFilters.js';
import '../planner/planner.css';

const CATEGORY_TYPES = ['stores', 'style'];

export default function OfferFilters({ filters, locations, onChange }) {
  const stores = offerLinks({ type: filters.type }, locations);
  const set = change => onChange({ ...filters, ...change });
  const filtered = Object.keys(ALL_OFFERS).some(key => filters[key] !== 'all');
  // A saved shop that does not serve the chosen cities stays visible, so it can be cleared.
  const known = filters.store === 'all' || stores.some(link => link.id === filters.store);
  return <div className="ua-offer-filters" role="group" aria-label="Filter offers">
    <div className="ua-offer-types">
      {[['all', 'All types'], ...Object.entries(OFFER_TYPES)].map(([id, label]) =>
        <button key={id} type="button" className="nw-btn" aria-pressed={filters.type === id}
          onClick={() => set({ type: id, store: 'all', category: 'all' })}>{label}</button>)}
    </div>
    <label>{filters.type === 'travel' ? 'Airline or site' : 'Store'}
      <select value={filters.store} onChange={event => set({ store: event.target.value })}>
        <option value="all">All</option>
        {!known && <option value={filters.store}>Not in your cities</option>}
        {stores.map(link => <option key={link.id} value={link.id}>{link.name}</option>)}
      </select></label>
    {(filters.type === 'all' || CATEGORY_TYPES.includes(filters.type)) && <label>Category
      <select value={filters.category} onChange={event => set({ category: event.target.value })}>
        <option value="all">All</option>
        {Object.entries(OFFER_CATEGORIES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>}
    {filtered && <button type="button" className="nw-btn" onClick={() => onChange({ ...ALL_OFFERS })}>Clear filters</button>}
  </div>;
}

export function OfferDirectory({ filters, locations }) {
  const links = offerLinks(filters, locations);
  if (!links.length) return null;
  const unread = UNPRICED_TYPES.includes(filters.type);
  return <section className="ua-offer-directory" aria-label="Official offer pages">
    <h3>Official offer pages</h3>
    <p>{unread ? `No verified ${filters.type === 'food' ? 'food offers' : 'airline fares'} feed is available yet, so no prices are shown. ` : 'Links, not verified offers. '}
      Check dates, stock and terms on the page.</p>
    {Object.entries(OFFER_TYPES).map(([type, label]) => {
      const rows = links.filter(link => link.type === type);
      return rows.length > 0 && <div key={type}><h4>{label}</h4>
        <ul>{rows.map(link => <li key={link.id}><a className="nw-btn" href={link.url} target="_blank" rel="noopener noreferrer">{link.name} ↗</a></li>)}</ul></div>;
    })}
  </section>;
}
