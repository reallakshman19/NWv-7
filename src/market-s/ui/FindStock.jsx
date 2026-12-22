import React, { useId, useState } from 'react';
import { searchStocks } from '../data/nseNames.js';
import { resolveNseResearchKey } from '../../market/features/equity/equityResearchResolution.js';

/** Type a name or a symbol. Enter opens the best match, or the typed symbol itself. */
export function FindStock({ onPick }) {
  const id = useId();
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const matches = searchStocks(text, 6);
  const typed = resolveNseResearchKey(text.trim().toUpperCase())?.slice(4) ?? null;
  const pick = symbol => { setText(''); setMessage(''); onPick(symbol); };
  const submit = event => {
    event.preventDefault();
    const symbol = matches[0]?.symbol ?? typed;
    if (symbol) pick(symbol); else setMessage('Type a company name or an NSE symbol, for example INFY.');
  };
  return <form className="ms-find" role="search" onSubmit={submit}>
    <input type="search" aria-label="Find a stock" aria-controls={id} placeholder="Find a stock: name or symbol" autoComplete="off" value={text} onChange={event => { setText(event.target.value); setMessage(''); }} />
    <ul id={id} className="ms-rows ms-menu" hidden={!text}>
      {matches.map(row => <li key={row.symbol}><button type="button" onClick={() => pick(row.symbol)}><span>{row.name}</span><small>{row.symbol}</small></button></li>)}
      {text && typed && !matches.some(row => row.symbol === typed) && <li><button type="button" onClick={() => pick(typed)}><span>Open NSE symbol {typed}</span></button></li>}
    </ul>
    {message && <p className="ms-note" role="alert">{message}</p>}
  </form>;
}
