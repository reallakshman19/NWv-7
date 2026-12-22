import React, { useEffect, useState } from 'react';
import { send } from '../client.js';
import { useMarketB } from '../context.js';
import { dayText, formatNumber } from '../format.js';
import { istDate } from '../../market-s/refresh/nseClock.js';
import { CURRENCIES } from '../../market-s/data/rates.js';
import { COINS } from '../../market-s/data/crypto.js';
import { Dialog, Problem } from '../ui/Parts.jsx';
import { Search } from '../ui/Search.jsx';

export const TRADE_KINDS = Object.freeze({ buy: 'Buy', sip: 'SIP', sell: 'Sell', dividend: 'Dividend', split: 'Split', bonus: 'Bonus', charge: 'Charge', deposit: 'Money in', withdraw: 'Money out' });
const MONEY = ['charge', 'deposit', 'withdraw'];
const OTHER = [['Gold and silver', [['GOLD|24', 'Gold 24K, grams'], ['GOLD|22', 'Gold 22K, grams'], ['GOLD|18', 'Gold 18K, grams'], ['SILVER|999', 'Silver, grams']]], ['Foreign cash', Object.entries(CURRENCIES).filter(([code]) => code !== 'INR').map(([code, name]) => ['CASH|' + code, `${code}, ${name}`])], ['Coins', Object.entries(COINS).map(([code, name]) => ['COIN|' + code, name])]];
const HINTS = { deposit: 'Only needed if you want this account to count its own cash. Then every rupee in and out has to be here.', split: 'A split of 1 share into 5 is 5 for 1.', bonus: 'A bonus of 1:1 is 1 new share for each 1 you hold.', dividend: 'What reached you for each unit, times the units you held that day.', charge: 'Something you paid that belongs to no trade, such as the yearly demat fee.' };

/** Adds or changes one row of the trade book. `start` can hold any of the answers. */
export function TradeForm({ start = {}, accounts, onClose }) {
  const { now, notify } = useMarketB(), today = istDate(now), [problem, setProblem] = useState(null), [busy, setBusy] = useState(false);
  const [row, setRow] = useState(() => ({ kind: 'buy', account: accounts[0] ?? 'Main', charges: '', note: '', ...start, day: start.day ? dayText(start.day) : today, qty: start.qty ?? '', price: start.price ?? '', per: 1, ...(['split', 'bonus'].includes(start.kind) && start.qty ? { qty: start.qty, per: 1 } : {}) }));
  const set = patch => { setRow({ ...row, ...patch }); setProblem(null); }, money = MONEY.includes(row.kind), ratio = ['split', 'bonus'].includes(row.kind), own = row.key?.startsWith('OWN|');
  const amount = Number(row.qty || (money ? 1 : 0)) * Number(row.price || 0), charges = Number(row.charges || 0);
  const wrong = (!money && !row.key) || (own && !row.key.slice(4).trim()) || !row.day || (ratio ? !(Number(row.qty) > 0 && Number(row.per) > 0) : money ? !(Number(row.price) > 0) : !(Number(row.qty) > 0) || row.price === '');
  const keep = again => {
    setBusy(true);
    const { per, symbol: _, savedAt: __, ...rest } = row;
    send('/trades', { ...rest, qty: money ? 1 : ratio ? Number(row.qty) / Number(per) : Number(row.qty), price: ratio ? null : Number(row.price), charges: row.charges === '' ? 0 : Number(row.charges), name: own ? row.key.slice(4) : row.name })
      .then(() => { notify(row.id ? 'Changed' : 'Added'); if (again) setRow({ ...row, qty: '', price: '', charges: '', note: '' }); else onClose(); }, setProblem).finally(() => setBusy(false));
  };
  useEffect(() => { if (row.key || money) document.querySelector('.mb-trade input[data-first]')?.focus(); }, [row.key, money]);
  return <Dialog title={row.id ? 'Change this row' : 'Add to your trades'} wide onClose={onClose}><form className="mb-form mb-form-wide mb-trade" onSubmit={event => { event.preventDefault(); keep(false); }}>
    <label>What happened <select value={row.kind} onChange={event => set({ kind: event.target.value })}>{Object.entries(TRADE_KINDS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    {!money && <div className="mb-row"><span>{own ? 'Name' : 'Share, fund or other'}</span>{own ? <span className="mb-tools"><input type="text" aria-label="Name" autoFocus maxLength={60} placeholder="Flat, deposit, unlisted share" value={row.key.slice(4)} onChange={event => set({ key: 'OWN|' + event.target.value })} /><button type="button" onClick={() => set({ key: null })}>Find it instead</button></span>
      : row.key ? <span className="mb-tools"><strong>{row.symbol ?? row.name ?? row.key.split('|')[1]}</strong><button type="button" onClick={() => set({ key: null, symbol: null })}>Another</button></span>
      : <span className="mb-tools"><Search only="owned" label="Find what you traded" placeholder="Share, ETF or fund" autoFocus onPick={found => set({ key: found.key, symbol: found.symbol, name: found.symbol })} />
        <select aria-label="Something else" value="" onChange={event => { const key = event.target.value, name = OTHER.flatMap(([, list]) => list).find(([id]) => id === key)?.[1]; set({ key, symbol: name }); }}><option value="">Something else</option>{OTHER.map(([title, list]) => <optgroup key={title} label={title}>{list.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</optgroup>)}<option value="OWN|">Anything without a market price</option></select></span>}</div>}
    <label>Date <input type="date" max={today} value={row.day} onChange={event => set({ day: event.target.value })} /></label>
    {ratio ? <div className="mb-row"><span>{row.kind === 'split' ? 'Becomes' : 'New units'}</span><span className="mb-tools"><input data-first type="number" min="0" step="any" aria-label="New units" className="mb-short-input" value={row.qty} onChange={event => set({ qty: event.target.value })} /> for each <input type="number" min="0" step="any" aria-label="Old units" className="mb-short-input" value={row.per} onChange={event => set({ per: event.target.value })} /> held</span></div>
      : <>{!money && <label>{row.kind === 'dividend' ? 'Units held' : 'Quantity'} <input data-first type="number" min="0" step="any" value={row.qty} onChange={event => set({ qty: event.target.value })} /></label>}
        <label>{money ? 'Amount, Rs' : row.kind === 'dividend' ? 'Dividend for each, Rs' : 'Price for each, Rs'} <input data-first={money || undefined} type="number" min="0" step="any" value={row.price} onChange={event => set({ price: event.target.value })} /></label>
        {!money && <label>{row.kind === 'dividend' ? 'Tax held back, Rs' : 'Brokerage and other charges, Rs'} <input type="number" min="0" step="any" value={row.charges ?? ''} onChange={event => set({ charges: event.target.value })} /></label>}</>}
    <label>Account <input type="text" maxLength={40} list="mb-accounts" value={row.account} onChange={event => set({ account: event.target.value })} /></label><datalist id="mb-accounts">{accounts.map(name => <option key={name} value={name} />)}</datalist>
    <label>Note <input type="text" maxLength={280} value={row.note ?? ''} onChange={event => set({ note: event.target.value })} /></label>
    {amount > 0 && !ratio && <p className="ms-note">{row.kind === 'sell' || row.kind === 'dividend' ? 'You receive' : row.kind === 'deposit' ? 'Added' : 'In all'} Rs {formatNumber(['sell', 'dividend'].includes(row.kind) ? amount - charges : money ? amount : amount + charges, 2)}.</p>}
    {HINTS[row.kind] && <p className="ms-note">{HINTS[row.kind]}</p>}{problem && <Problem error={problem} />}
    <div className="mb-tools"><button type="submit" disabled={wrong || busy}>{row.id ? 'Keep' : 'Add'}</button>{!row.id && <button type="button" disabled={wrong || busy} onClick={() => keep(true)}>Add, then another</button>}</div>
  </form></Dialog>;
}
