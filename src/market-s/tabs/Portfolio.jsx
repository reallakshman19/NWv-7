import React, { useEffect, useState } from 'react';
import { useFundStore } from '../../market/features/funds/fundStore.js';
import { resolveNseResearchKey } from '../../market/features/equity/equityResearchResolution.js';
import { readEvents } from '../../market/features/portfolio/portfolioEventStore.js';
import { portfolioStore, usePortfolioStore } from '../../market/features/portfolio/portfolioStore.js';
import { useVerifiedPortfolioMarks } from '../../market/features/portfolio/useVerifiedPortfolioMarks.js';
import { portfolioPositionKey } from '../../market/features/portfolio/listingIdentity.js';
import { KARATS, ledgerRows, totalsOf, valueHoldings } from '../data/holdings.js';
import { shortFundName } from '../data/funds.js';
import { CURRENCIES } from '../data/rates.js';
import { istDate } from '../refresh/nseClock.js';
import { useMarketItems } from '../refresh/marketSEngine.js';
import { addAsset, removeAsset, useAssets } from '../ui/assets.js';
import { useMarketS } from '../ui/context.js';
import { formatClock, formatDay, formatNumber } from '../ui/format.js';
import { FundSearch } from '../ui/FundSearch.jsx';
import { Change, Choice, SourceLine } from '../ui/parts.jsx';
import { useWide } from '../ui/useWide.js';
import { Calculators } from './Calculators.jsx';

const rs = value => formatNumber(value, 0);
const run = async (id, task) => {
  try { return await portfolioStore.runOwnedMutation(task, [id]); } catch (error) { return { ok: false, error: error.message }; }
};
const problemOf = result => (result?.ok ? '' : result?.errors?.join('. ') || result?.error || 'It was not kept. Try again.');

/** Splits and bonuses entered on the old Market page change how many shares are held. */
function useAccountEvents(account) {
  const [state, setState] = useState({ id: null, events: [], failed: false });
  const { id, updatedAt } = account;
  useEffect(() => {
    let current = true;
    if (!globalThis.indexedDB) return undefined;
    readEvents(id).then(events => { if (current) setState({ id, events, failed: false }); }, () => { if (current) setState({ id, events: [], failed: true }); });
    return () => { current = false; };
  }, [id, updatedAt]);
  return state.id === id ? state : { events: [], failed: false };
}

function PickFund({ value, onPick }) {
  const { savedCodes } = useFundStore().state;
  const read = useMarketItems(savedCodes.map(code => 'fund:' + code));
  const [searching, setSearching] = useState(!savedCodes.length);
  const name = code => { const fund = read('fund:' + code).value; return fund ? shortFundName(fund.name) : `Fund ${code}`; };
  if (searching) return <div className="ms-stack"><FundSearch onPick={(code, text) => { onPick(code, text); setSearching(false); }} />
    {savedCodes.length > 0 && <button type="button" onClick={() => setSearching(false)}>Choose from my funds</button>}</div>;
  return <div className="ms-line"><label>Fund <select required value={value.symbol} onChange={event => onPick(event.target.value, name(event.target.value))}>
    <option value="">Choose</option>{value.symbol && !savedCodes.includes(value.symbol) && <option value={value.symbol}>{value.name}</option>}
    {savedCodes.map(code => <option key={code} value={code}>{name(code)}</option>)}</select></label>
  <button type="button" onClick={() => setSearching(true)}>Search all funds</button></div>;
}

const KINDS = [['fund', 'Fund'], ['stock', 'Stock'], ['gold', 'Gold'], ['cash', 'Cash']];

/** Adds a buy or sale to the ledger, or an entry of gold or cash. */
function AddHolding({ accountId, start = {}, onDone }) {
  const { now } = useMarketS();
  const fixed = Boolean(start.instrumentKey);
  const [form, setForm] = useState({ kind: 'fund', type: 'BUY', symbol: '', name: '', date: istDate(now), quantity: '', price: '', fee: '0', karat: '22', currency: 'OMR', paid: '', ...start });
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const set = change => { setForm({ ...form, ...change }); setProblem(''); };
  const text = key => ({ value: form[key], onChange: event => set({ [key]: event.target.value }) });
  const ledger = form.kind === 'fund' || form.kind === 'stock';
  const submit = async event => {
    event.preventDefault();
    if (!ledger) {
      const paid = form.paid === '' ? null : Number(form.paid);
      const result = addAsset({ kind: form.kind, quantity: Number(form.quantity), paid, karat: form.karat, currency: form.currency });
      if (result.ok) onDone(); else setProblem(result.error);
      return;
    }
    const instrumentKey = start.instrumentKey ?? (form.kind === 'fund' ? form.symbol && 'FUND:' + form.symbol : resolveNseResearchKey(form.symbol.trim().toUpperCase()));
    if (!instrumentKey) { setProblem(form.kind === 'fund' ? 'Choose a fund.' : 'Type an NSE symbol, for example INFY.'); return; }
    if (form.date > istDate(now)) { setProblem('The date is in the future.'); return; }
    setBusy(true);
    const result = await run(accountId, () => portfolioStore.addTransaction(accountId, {
      type: form.type, instrumentKey, date: form.date, quantity: form.quantity, price: form.price, fee: form.fee, ...(start.listingIdentity ? { listingIdentity: start.listingIdentity } : {}),
    }));
    setBusy(false);
    if (result?.ok) onDone(); else setProblem(problemOf(result));
  };
  return <form className="ms-box ms-stack" onSubmit={submit}>
    <h2>{fixed ? `Buy or sale of ${form.name}` : 'Add holding'}</h2>
    {!fixed && <Choice label="Kind" value={form.kind} onChange={kind => set({ kind, symbol: '', name: '' })} options={KINDS} />}
    {!fixed && form.kind === 'fund' && <PickFund value={form} onPick={(symbol, name) => set({ symbol, name })} />}
    <div className="ms-form">
      {!fixed && form.kind === 'stock' && <label>NSE symbol <input required autoCapitalize="characters" placeholder="INFY" {...text('symbol')} /></label>}
      {ledger && <label>Bought or sold <select {...text('type')}><option value="BUY">Bought</option><option value="SELL">Sold</option></select></label>}
      {ledger && <label>Date <input type="date" required max={istDate(now)} {...text('date')} /></label>}
      {form.kind === 'gold' && <label>Purity <select {...text('karat')}>{Object.keys(KARATS).reverse().map(karat => <option key={karat} value={karat}>{karat}K</option>)}</select></label>}
      {form.kind === 'cash' && <label>Currency <select {...text('currency')}>{Object.entries(CURRENCIES).map(([code, name]) => <option key={code} value={code}>{code}, {name}</option>)}</select></label>}
      <label>{{ fund: 'Units', stock: 'Shares', gold: 'Grams', cash: 'Amount' }[form.kind]} <input type="number" inputMode="decimal" min="0" step="any" required {...text('quantity')} /></label>
      {ledger ? <><label>{form.kind === 'fund' ? 'NAV, Rs' : 'Price each, Rs'} <input type="number" inputMode="decimal" min="0" step="any" required {...text('price')} /></label>
        <label>Charges, Rs <input type="number" inputMode="decimal" min="0" step="any" {...text('fee')} /></label></>
        : <label>Paid in all, Rs <input type="number" inputMode="decimal" min="0" step="any" placeholder="if known" {...text('paid')} /></label>}
    </div>
    {problem && <p role="alert" className="ms-warn">{problem}</p>}
    <div className="ms-line"><button type="submit" disabled={busy}>Add</button><button type="button" onClick={onDone}>Cancel</button></div>
  </form>;
}

function TypePrice({ row, accountId, today, onDone }) {
  const [price, setPrice] = useState('');
  const [problem, setProblem] = useState('');
  const submit = async event => {
    event.preventDefault();
    const result = await run(accountId, () => portfolioStore.setManualPriceMark(accountId, row.key, price, today));
    if (result?.ok) onDone(); else setProblem(problemOf(result));
  };
  return <form className="ms-line" onSubmit={submit}><label>Price today, Rs <input className="ms-amount" type="number" inputMode="decimal" min="0" step="any" required value={price} onChange={event => setPrice(event.target.value)} /></label>
    <button type="submit">Use this price</button><button type="button" onClick={onDone}>Cancel</button>{problem && <p role="alert" className="ms-warn">{problem}</p>}</form>;
}

const quantity = row => ({ fund: `${formatNumber(row.units, row.units % 1 ? 3 : 0)} units`, stock: formatNumber(row.units, 0), gold: `${formatNumber(row.units, row.units % 1 ? 2 : 0)} g`, cash: formatNumber(row.units, row.units % 1 ? 2 : 0) })[row.kind];
const pricedBy = (row, now) => (row.broken ? 'sold more than held' : row.value === null ? (row.kind === 'stock' ? 'price card' : 'no price yet')
  : row.by === 'gold' ? `gold ${formatClock(row.at)}` : row.by === 'rate' ? (row.date && row.currency !== 'INR' ? `rate ${formatDay(row.date, now)}` : '') : row.by === 'typed' ? `typed ${formatDay(row.date, now)}` : `NAV ${formatDay(row.date, now)}`);

/** What opens under a holding: its trades, and what can be done with it. */
function Detail({ row, account, onClose }) {
  const { now, go } = useMarketS();
  const [mode, setMode] = useState(null);
  const [problem, setProblem] = useState('');
  if (row.kind === 'gold' || row.kind === 'cash') return <div className="ms-line"><button type="button" onClick={() => { const result = removeAsset(row.id); if (!result.ok) setProblem(result.error); }}>Remove {row.name}</button>{problem && <p role="alert" className="ms-warn">{problem}</p>}</div>;
  const trades = account.transactions.filter(trade => { try { return portfolioPositionKey(trade) === row.key; } catch { return false; } });
  const listingIdentity = trades.find(trade => trade.listingIdentity)?.listingIdentity;
  const remove = async trade => setProblem(problemOf(await run(account.id, () => portfolioStore.deleteTransaction(account.id, trade.id, trade))));
  return <div className="ms-stack">
    <ul className="ms-trades">{trades.map(trade => <li key={trade.id}>
      <span>{trade.type === 'BUY' ? 'Bought' : 'Sold'} {formatNumber(trade.quantity, trade.quantity % 1 ? 3 : 0)} at {formatNumber(trade.price, 2)}
        <small>{formatDay(trade.date, now)}, charges {trade.fee === null ? 'not entered' : formatNumber(trade.fee, 2)}</small></span>
      <button type="button" className="ms-plain" onClick={() => { if (window.confirm(`Remove this ${trade.type === 'BUY' ? 'buy' : 'sale'} of ${row.name} on ${formatDay(trade.date, now)}?`)) void remove(trade); }}>Remove</button></li>)}</ul>
    {problem && <p role="alert" className="ms-warn">{problem}</p>}
    {mode === 'trade' ? <AddHolding accountId={account.id} start={{ kind: row.kind, instrumentKey: row.instrumentKey, name: row.kind === 'fund' ? shortFundName(row.name) : row.name, listingIdentity }} onDone={() => setMode(null)} />
      : mode === 'price' ? <TypePrice row={row} accountId={account.id} today={istDate(now)} onDone={() => setMode(null)} />
        : <div className="ms-line"><button type="button" onClick={() => setMode('trade')}>Add a buy or sale</button>
          {row.kind === 'stock' ? <><button type="button" onClick={() => setMode('price')}>Type a price</button><button type="button" onClick={() => go({ tab: 'stocks', sub: 'research', key: row.symbol })}>Open price card</button></>
            : <button type="button" onClick={() => go({ tab: 'funds', sub: 'find', key: row.symbol })}>Open fund</button>}
          <button type="button" onClick={onClose}>Close</button></div>}
  </div>;
}

function Holdings() {
  const { now } = useMarketS();
  const wide = useWide();
  const { state } = usePortfolioStore();
  const assets = useAssets();
  const account = state.portfolios.find(row => row.id === state.activePortfolioId) ?? state.portfolios[0];
  const { events, failed } = useAccountEvents(account);
  const marks = useVerifiedPortfolioMarks(account);
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const today = istDate(now);
  const ledger = ledgerRows(account.transactions, events, today);
  const codes = [...new Set(ledger.filter(row => row.instrumentKey.startsWith('FUND:')).map(row => row.instrumentKey.slice(5)))];
  const ids = [...codes.map(code => 'fund:' + code), ...(assets.some(row => row.kind === 'gold') ? ['metal:XAU'] : []), ...(assets.length ? ['rates'] : [])];
  const read = useMarketItems(ids);
  const rows = valueHoldings({ ledger, marks, assets, fund: code => read('fund:' + code).value, gold: ids.includes('metal:XAU') ? read('metal:XAU').value : null, rates: assets.length ? read('rates').value : null });
  const total = totalsOf(rows);
  const name = row => (row.kind === 'fund' ? shortFundName(row.name) : row.name);
  const noCharges = rows.some(row => row.noCharges);
  const chosen = rows.find(row => row.key === open);
  const detail = chosen && <Detail key={chosen.key} row={chosen} account={account} onClose={() => setOpen(null)} />;
  return <div className="ms-stack">
    {state.portfolios.length > 1 && <Choice label="Account" value={account.id} onChange={id => { setOpen(null); void run(id, () => portfolioStore.switchPortfolio(id)); }} options={state.portfolios.map(row => [row.id, row.name])} />}
    {state.storageWarning && <p role="alert" className="ms-warn">{state.storageWarning}</p>}
    {rows.length > 0 && <section className="ms-box ms-total"><div><h2>Priced now, Rs</h2><p><strong className="ms-big">{rs(total.value)}</strong></p></div>
      <p>{total.priced} of {total.all} holdings{total.gain !== null && <><br />Gain <Change value={total.gain} /></>}</p></section>}
    {adding ? <AddHolding accountId={account.id} onDone={() => setAdding(false)} /> : <div className="ms-line"><button type="button" onClick={() => setAdding(true)}>Add holding</button></div>}
    {!rows.length && !adding && <p className="ms-quiet">Nothing here yet. Add a fund, stock, gold or cash to see its value today.</p>}
    {rows.length > 0 && <section className="ms-box">
      {wide ? <table className="ms-table ms-pickable"><thead><tr><th>Holding</th><th className="ms-num">Quantity</th><th className="ms-num">Paid, Rs</th><th className="ms-num">Now, Rs</th><th className="ms-num">Gain</th><th className="ms-num">Priced by</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.key} aria-selected={row.key === open}>
          <td><button type="button" onClick={() => setOpen(row.key === open ? null : row.key)}>{name(row)}</button></td><td className="ms-num">{quantity(row)}</td><td className="ms-num">{formatNumber(row.paid, 0)}</td>
          <td className="ms-num"><strong>{rs(row.value)}</strong></td><td className="ms-num"><Change value={row.gain} /></td><td className="ms-num">{pricedBy(row, now)}</td></tr>)}</tbody></table>
        : <ul className="ms-rows ms-fundrows">{rows.map(row => <li key={row.key}><button type="button" aria-expanded={row.key === open} onClick={() => setOpen(row.key === open ? null : row.key)}>
        <span>{name(row)}</span><strong className="ms-num">{rs(row.value)}</strong><small>{[quantity(row), pricedBy(row, now)].filter(Boolean).join(', ')}</small><span className="ms-num"><Change value={row.gain} /></span></button>{row.key === open && detail}</li>)}</ul>}
    </section>}
    {wide && chosen && <section className="ms-box"><h2>{name(chosen)}</h2>{detail}</section>}
    {failed && <p className="ms-note ms-warn">Splits and bonuses could not be read, so share counts may be out.</p>}
    <SourceLine states={ids.map(id => read(id))}>Kept only in this browser. World gold price, no duty or GST.{noCharges && ' Some trades have no charges entered; those count as zero.'}</SourceLine>
  </div>;
}

export default function Portfolio({ sub, itemKey }) {
  return sub === 'calculators' ? <Calculators itemKey={itemKey} /> : <Holdings />;
}
