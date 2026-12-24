import React, { useState } from 'react';
import { HUB_CATEGORIES, isHubCategoryOff, normalizeHubSettings, switchHubCategory } from '../../config/hubCategories.js';
import './hub.css';

const without = (rows, value) => rows.filter(row => row !== value);

/** Choose, order and narrow Hub categories. Used by the Hub and by Settings. */
export default function HubCustomise({ value, onChange, feed = null, language = 'en' }) {
  const [draft, setDraft] = useState('');
  const hub = normalizeHubSettings(value);
  const byId = new Map(HUB_CATEGORIES.map(row => [row.id, row]));
  const counts = new Map((feed?.categories || []).map(row => [row.id, row]));
  const move = (id, step) => {
    const order = [...hub.order];
    const at = order.indexOf(id);
    [order[at], order[at + step]] = [order[at + step], order[at]];
    onChange({ order });
  };
  const toggle = (key, list) => onChange({ [list]: hub[list].includes(key) ? without(hub[list], key) : [...hub[list], key] });
  const add = event => {
    event.preventDefault();
    if (draft.trim()) onChange({ favourites: [...hub.favourites, draft] });
    setDraft('');
  };
  return (
    <div className="hub-customise">
      <section>
        <h3>Favourite teams, players and names</h3>
        <p>Stories that mention one of these move to the top of the Hub.</p>
        <form className="hub-customise__add" onSubmit={add}>
          <input value={draft} maxLength={60} onChange={event => setDraft(event.target.value)} placeholder="e.g. Chennai Super Kings" aria-label="Add a favourite" />
          <button type="submit" disabled={!draft.trim()}>Add</button>
        </form>
        {hub.favourites.length > 0 && <div className="hub-chips">{hub.favourites.map(name => (
          <button type="button" key={name} aria-label={`Remove favourite ${name}`} onClick={() => onChange({ favourites: without(hub.favourites, name) })}>★ {name} ×</button>))}</div>}
      </section>
      <section>
        <h3>Categories</h3>
        <ul className="hub-customise__list">{hub.order.map((id, index) => {
          const category = byId.get(id);
          const off = isHubCategoryOff(hub, id, language);
          return (
            <li key={id} className={off ? 'is-off' : ''}>
              <div className="hub-customise__row">
                <label><input type="checkbox" checked={!off} onChange={() => onChange(switchHubCategory(hub, id, off, language))} /> <span aria-hidden="true">{category.icon}</span> {category.label}</label>
                <span>
                  <button type="button" disabled={index === 0} aria-label={`Move ${category.label} up`} onClick={() => move(id, -1)}>↑</button>
                  <button type="button" disabled={index === hub.order.length - 1} aria-label={`Move ${category.label} down`} onClick={() => move(id, 1)}>↓</button>
                </span>
              </div>
              {!off && category.subs.length > 0 && <div className="hub-chips" role="group" aria-label={`${category.label} choices`}>{category.subs.map(sub => {
                const key = `${id}:${sub.id}`;
                const on = !hub.hiddenSubs.includes(key);
                const available = counts.get(id)?.subs.find(row => row.id === sub.id)?.available;
                return <button type="button" key={sub.id} aria-pressed={on} onClick={() => toggle(key, 'hiddenSubs')}>{on ? '✓ ' : ''}{sub.label}{available != null ? ` (${available})` : ''}</button>;
              })}</div>}
              {category.language && <small>Headlines in Tamil, from Tamil publishers.</small>}
              {category.hideWhenThin && <small>Appears only when at least three real trending stories exist.</small>}
            </li>
          );
        })}</ul>
      </section>
    </div>
  );
}
