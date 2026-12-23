import React, { useState } from 'react';

const PAGE = 6;

export function UpAheadSearchBox({ value, onChange }) {
  return (
    <div className="ua-search" role="search">
      <input type="search" value={value} onChange={event => onChange(event.target.value)} enterKeyHint="search" autoComplete="off"
        placeholder="Search all tabs" aria-label="Search all Up Ahead tabs"
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') onChange(''); }} />
      {value && <button type="button" className="nw-btn" onClick={() => onChange('')}>Clear</button>}
    </div>
  );
}

function Group({ label, items, render }) {
  const [limit, setLimit] = useState(PAGE);
  return (
    <section className="ua-search-group" aria-label={label}>
      <h2>{label} <span>({items.length})</span></h2>
      {render(items.slice(0, limit))}
      {items.length > limit && <button type="button" className="nw-btn nw-btn--block" onClick={() => setLimit(value => value + 4 * PAGE)}>Show more ({items.length - limit})</button>}
    </section>
  );
}

// Results from every tab, grouped by the tab they belong to.
export function UpAheadSearchResults({ query, groups, loading }) {
  if (!query.trim()) return null;
  const found = groups.filter(group => group.items.length);
  const total = found.reduce((sum, group) => sum + group.items.length, 0);
  return (
    <div className="ua-tab-view">
      <p className="ua-source-context" role="status">{total ? `${total} result${total === 1 ? '' : 's'}` : `Nothing found for “${query.trim()}”`} in your chosen cities, now and later. Saved filters are not used here.
        {loading && ' Still loading some items.'}</p>
      {found.map(group => <Group key={`${group.label}|${query}`} {...group} />)}
    </div>
  );
}
