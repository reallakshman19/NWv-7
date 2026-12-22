import React, { useEffect, useMemo, useState } from 'react';
import { searchLocalFundSuggestions } from '../../market/features/funds/fundDirectory.js';
import { findFunds, isDirect, loadDirectory, searchFunds, shortFundName } from '../data/funds.js';
import { houseOf, kindOf } from '../data/fundViews.js';

/**
 * Searches while the reader types. The first answer is MFapi's short search,
 * then its full list takes over. If neither answers, a short built-in list does.
 */
function useFundSearch(query) {
  const [quick, setQuick] = useState({ query: '', rows: [], note: null });
  const [all, setAll] = useState(null);
  const text = query.trim(), searching = text.length >= 3;
  useEffect(() => {
    if (!searching || all) return undefined;
    let here = true;
    loadDirectory().then(list => { if (here) setAll(list); }, () => {});
    return () => { here = false; };
  }, [searching, all]);
  useEffect(() => {
    if (!searching || all) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const rows = await searchFunds(text, AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]));
        setQuick({ query: text, rows, note: 'First matches only. The full list is loading.' });
      } catch {
        if (controller.signal.aborted) return;
        const local = searchLocalFundSuggestions(text, { limit: 20 }).map(row => ({ code: row.schemeCode, name: row.schemeName }));
        setQuick({ query: text, rows: local, note: 'The fund list did not answer. Showing a few common funds.' });
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text, searching, all]);
  const rows = useMemo(() => (all && searching ? findFunds(all, text) : quick.rows), [all, searching, text, quick.rows]);
  return { rows, note: all ? null : quick.note, busy: searching && !all && quick.query !== text };
}

/** Search box, filters and results. `card` shows beside the list, or under the picked row on a phone. */
export function FundSearch({ onPick, selected = null, card = null, wide = true }) {
  const [query, setQuery] = useState('');
  const [house, setHouse] = useState('');
  const [kind, setKind] = useState('');
  const [direct, setDirect] = useState(true);
  const { rows, note, busy } = useFundSearch(query);
  const found = rows.filter(row => !direct || isDirect(row.name)).map(row => ({ ...row, house: row.house ?? houseOf(row.name), kind: kindOf(row.name) }));
  const list = found.filter(row => (!house || row.house === house) && (!kind || row.kind === kind));
  const names = key => [...new Set(found.map(row => row[key]))].sort();
  const short = query.trim().length < 3, inList = list.some(row => row.code === selected);
  return <div className="ms-stack">
    <div className="ms-line">
      <input type="search" aria-label="Find a fund" placeholder="Fund name, at least 3 letters" value={query} onChange={event => { setQuery(event.target.value); setHouse(''); setKind(''); }} />
      {!short && <><select aria-label="Fund house" value={house} onChange={event => setHouse(event.target.value)}><option value="">Any house</option>{names('house').map(name => <option key={name}>{name}</option>)}</select>
        <select aria-label="Category" value={kind} onChange={event => setKind(event.target.value)}><option value="">Any category</option>{names('kind').map(name => <option key={name}>{name}</option>)}</select></>}
      <label className="ms-switch"><input type="checkbox" checked={direct} onChange={event => setDirect(event.target.checked)} /> Direct plans only</label>
    </div>
    {!wide && !inList && card}
    <div className={card && wide ? 'ms-columns' : 'ms-stack'}>
      <section className="ms-box"><h2>{short ? 'Type a fund name' : busy ? 'Searching' : `${list.length} found`}</h2>
        {note && <p className="ms-note ms-warn">{note}</p>}
        {short ? <p className="ms-quiet">For example “flexi cap” or “UTI nifty”.</p>
          : <ul className="ms-rows ms-found">{list.slice(0, 40).map(row => <li key={row.code}>
            <button type="button" aria-pressed={selected ? row.code === selected : undefined} onClick={() => onPick(row.code, shortFundName(row.name))}><span>{shortFundName(row.name)}</span><small>{row.kind}</small></button>
            {!wide && row.code === selected && card}</li>)}</ul>}
        {list.length > 40 && <p className="ms-note">Showing 40. Type more to narrow it down.</p>}
      </section>
      {wide && card}
    </div>
  </div>;
}
