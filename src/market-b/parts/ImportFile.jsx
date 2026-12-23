import React, { useState } from 'react';
import { reload, reloadAll, send } from '../client.js';
import { useMarketB } from '../context.js';
import { formatDay, dayText, formatNumber, NONE } from '../format.js';
import { Dialog, Problem, Quiet } from '../ui/Parts.jsx';
import { Table } from '../ui/Table.jsx';
import { TRADE_KINDS } from './TradeForm.jsx';

const WHAT = { account: 'an account from the old Market page', workspace: 'a full backup of the old Market page', lists: 'the lists of the old Market page', csv: 'a table of trades' };
const FIELDS = [['day', 'Date'], ['kind', 'Buy or sell'], ['symbol', 'Symbol or fund name'], ['isin', 'ISIN'], ['code', 'Scheme or BSE code'], ['exchange', 'Exchange'], ['qty', 'Quantity'], ['price', 'Price'], ['amount', 'Amount'], ['charges', 'Charges'], ['account', 'Account'], ['segment', 'Segment'], ['note', 'Note']];
const plural = (count, one, many = one + 's') => `${formatNumber(count, 0)} ${count === 1 ? one : many}`;
const COLUMNS = [
  { id: 'day', label: 'Date', kind: 'day', get: row => row.day, render: row => formatDay(dayText(row.day)) }, { id: 'kind', label: 'What', kind: 'text', get: row => TRADE_KINDS[row.kind] }, { id: 'name', label: 'Holding', kind: 'text', get: row => (['charge', 'deposit', 'withdraw'].includes(row.kind) ? '' : row.unknown ? row.said : row.name), render: (row, value) => (row.unknown ? <span className="ms-warn">{value}, not found</span> : value) },
  { id: 'qty', label: 'Quantity', kind: 'number', digits: 4, get: row => (['charge', 'deposit', 'withdraw'].includes(row.kind) ? null : row.qty), render: (row, value) => (value === null ? NONE : Number(value.toFixed(4)).toLocaleString('en-IN', { maximumFractionDigits: 4 })) }, { id: 'price', label: 'Price', kind: 'number', digits: 2, get: row => row.price }, { id: 'charges', label: 'Charges', kind: 'number', digits: 2, get: row => row.charges },
  { id: 'account', label: 'Account', kind: 'text', get: row => row.account }, { id: 'held', label: '', kind: 'text', get: row => (row.held ? 'Already here' : row.fills > 1 ? `${row.fills} fills joined` : '') },
];

/** Shows what a file holds before anything is kept. */
export function ImportFile({ accounts, onClose }) {
  const { notify } = useMarketB(), [seen, setSeen] = useState(null), [problem, setProblem] = useState(null), [busy, setBusy] = useState(false), [options, setOptions] = useState({ account: accounts[0] ?? 'Main', join: true, charges: 'none' });
  const work = (promise, then) => { setBusy(true); setProblem(null); promise.then(then, setProblem).finally(() => setBusy(false)); };
  const choose = event => { const file = event.target.files[0]; if (file) work(file.text().then(text => send('/portfolio/open', { name: file.name, text })), setSeen); };
  const change = patch => { const next = { ...options, ...patch }; setOptions(next); work(send('/portfolio/preview', { id: seen.id, ...next }), setSeen); };
  const take = () => work(send('/portfolio/import', { id: seen.id, ...options }), result => { notify(`Added ${plural(result.rows, 'row')}. You can take them back under Trades > Imports`); reload('/portfolio/imports'); reloadAll('/docs/'); onClose(); });
  const lists = seen?.lists, extras = lists ? [[lists.stocks, 'stock'], [lists.funds, 'fund'], [lists.others, 'currency pair or coin', 'currency pairs and coins'], [lists.notes, 'note']].filter(([count]) => count).map(item => plural(...item)) : [], nothing = seen && !seen.fresh && !extras.length;
  return <Dialog title="Import trades" wide onClose={onClose}>
    <p>Takes your broker&apos;s tradebook as CSV, and the files from Settings &gt; Market records in the old app. Nothing is kept until you say so.</p>
    <div className="mb-tools"><input type="file" aria-label="File to import" accept=".csv,.txt,.json,text/csv,application/json" disabled={busy} onChange={choose} />{busy && <span className="ms-quiet">Reading</span>}</div>
    {problem && <Problem error={problem} />}
    {seen && <>
      <p><strong>{seen.name}</strong> is {WHAT[seen.what]}. {seen.count > 0 ? `It holds ${plural(seen.count, 'row')} for ${seen.accounts.join(', ')}. ` : ''}{seen.held > 0 && `${plural(seen.held, 'row is', 'rows are')} here already and will be left out. `}{extras.length > 0 && `It also brings ${extras.join(', ')}, as lists and notes of their own. `}{seen.prices > 0 && `${plural(seen.prices, 'typed price')} will be used where no source has one. `}{seen.what === 'workspace' && 'Its price archive is not needed here, because Market_B keeps its own. '}{lists?.cashPlan && 'The cash plan stays on the public page. '}</p>
      {seen.headers && <><fieldset className="mb-pick mb-map"><legend>Which column holds what</legend>{FIELDS.map(([id, label]) => <label key={id}>{label} <select value={seen.map[id] ?? ''} onChange={event => change({ map: { ...options.map, [id]: event.target.value === '' ? null : Number(event.target.value) } })}><option value="">None</option>{seen.headers.map((name, index) => <option key={index} value={index}>{name || `Column ${index + 1}`}</option>)}</select></label>)}</fieldset>
        <div className="mb-tools"><label>Account <input type="text" maxLength={40} defaultValue={options.account} onBlur={event => { if (event.target.value !== options.account) change({ account: event.target.value }); }} /></label>
          <label>Dates are <select value={seen.order} onChange={event => change({ order: event.target.value })}><option value="DMY">day first, 31/12</option><option value="MDY">month first, 12/31</option></select></label>
          <label>If charges are missing <select value={options.charges} onChange={event => change({ charges: event.target.value })}><option value="none">there were none</option><option value="unknown">mark them as not known</option></select></label>
          <label><input type="checkbox" checked={options.join} onChange={event => change({ join: event.target.checked })} />Join the fills of one day</label></div></>}
      {seen.unknown.length > 0 && <p className="ms-warn">No source knows {seen.unknown.slice(0, 6).join(', ')}{seen.unknown.length > 6 ? ` and ${seen.unknown.length - 6} more` : ''}. {seen.unknown.length === 1 ? 'It comes in by name, and you can say later what it is.' : 'They come in by name, and you can say later what they are.'}</p>}
      {seen.short.length > 0 && <details open={seen.short.length < 4}><summary className="ms-warn">{plural(seen.short.length, 'sale has', 'sales have')} too few units before {seen.short.length === 1 ? 'it' : 'them'}. An earlier purchase, a bonus or a split is not in this file</summary><ul>{seen.short.map(text => <li key={text}>{text}</li>)}</ul></details>}
      {seen.left > 0 && <details><summary>{plural(seen.left, 'line')} left out</summary><ul>{seen.bad.map(row => <li key={row.row}>Line {row.row}: {row.why}</li>)}</ul></details>}
      {seen.rows.length > 0 ? <div className="mb-short"><Table label="What the file holds" file="import-preview" columns={COLUMNS} rows={seen.rows.map((row, index) => ({ ...row, id: undefined, holding: row.key, key: String(index) }))} toneOf={row => (row.unknown ? 'notice' : undefined)} /></div> : !extras.length && <Quiet>No trades in it.</Quiet>}
      {seen.count > seen.rows.length && <p className="ms-source">The first {seen.rows.length} of {seen.count}.</p>}
      <div className="mb-tools"><button type="button" disabled={busy || nothing} onClick={take}>{nothing ? 'Everything is here already' : seen.fresh ? `Add ${plural(seen.fresh, 'row')}` : 'Add these'}</button><button type="button" onClick={onClose}>Cancel</button></div>
    </>}
  </Dialog>;
}
