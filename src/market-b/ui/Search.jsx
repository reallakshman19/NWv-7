import React, { useEffect, useId, useRef, useState } from 'react';
import { call } from '../client.js';

/** Finds shares, indices, futures, commodities, world symbols, currency pairs, metals, coins and funds. `only` keeps it to 'shares', 'funds' or 'owned', which is both. */
export function Search({ onPick, placeholder = 'Find a symbol or name', autoFocus, inputRef, commands = [], only, label = 'Find a symbol' }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState({ text: '', rows: [] });
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const own = useRef(null), list = useId();
  const input = inputRef ?? own;
  const words = text.trim().toLowerCase();
  useEffect(() => {
    if (!words) return undefined;
    let current = true;
    const timer = setTimeout(() => call('GET', '/search?q=' + encodeURIComponent(words) + (only ? '&only=' + only : '')).then(rows => { if (current) { setFound({ text: words, rows }); setAt(0); } }, () => {}), 90);
    return () => { current = false; clearTimeout(timer); };
  }, [words, only]);
  const actions = words ? commands.filter(item => item.label.toLowerCase().includes(words)).slice(0, 4) : [];
  const rows = words ? [...(found.rows ?? []), ...actions] : [];
  const choose = item => {
    if (!item) return;
    setText(''); setOpen(false);
    if (item.run) item.run(); else onPick(item);
  };
  const keys = event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setAt((at + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % (rows.length || 1)); }
    else if (event.key === 'Enter') { event.preventDefault(); if (found.text === words || actions.length) choose(rows[at]); }
    else if (event.key === 'Escape') { setText(''); setOpen(false); event.currentTarget.blur(); }
  };
  return <div className="mb-search">
    <input ref={input} type="text" value={text} placeholder={placeholder} autoFocus={autoFocus} role="combobox" aria-label={label} aria-expanded={open && rows.length > 0} aria-controls={list} aria-activedescendant={rows[at] ? `${list}-${at}` : undefined} autoComplete="off" spellCheck="false"
      onChange={event => { setText(event.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={keys} />
    {open && words && <ul id={list} role="listbox">
      {rows.map((item, index) => <li key={item.key ?? item.label} id={`${list}-${index}`} role="option" aria-selected={index === at} onMouseEnter={() => setAt(index)} onMouseDown={event => { event.preventDefault(); choose(item); }}>
        <strong>{item.symbol ?? item.label}</strong><span className="ms-clip">{item.name}</span><small>{item.kind ?? 'Command'}</small>
      </li>)}
      {!rows.length && <li className="ms-quiet">{found.text === words ? 'Nothing found' : 'Looking'}</li>}
    </ul>}
  </div>;
}
