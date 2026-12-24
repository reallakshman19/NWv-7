import React, { useState } from 'react';
import { reload, reloadAll, send } from '../client.js';
import { useMarketB } from '../context.js';
import { readStatement } from '../statementFile.js';
import { formatDay, dayText, formatNumber, NONE } from '../format.js';
import { Dialog, Problem, Quiet } from '../ui/Parts.jsx';
import { Table } from '../ui/Table.jsx';
import { TRADE_KINDS } from './TradeForm.jsx';

const WHAT = { account: 'an account from Settings > Market records', workspace: 'the full backup from Settings > Market records', lists: 'the lists from Settings > Market records', csv: 'a table of trades', statement: 'a mutual fund statement' };
const FIELDS = [['day', 'Date'], ['kind', 'Buy or sell'], ['symbol', 'Symbol or fund name'], ['isin', 'ISIN'], ['code', 'Scheme or BSE code'], ['exchange', 'Exchange'], ['qty', 'Quantity'], ['price', 'Price'], ['amount', 'Amount'], ['charges', 'Charges'], ['account', 'Account'], ['segment', 'Segment'], ['note', 'Note']];
const plural = (count, one, many = one + 's') => `${formatNumber(count, 0)} ${count === 1 ? one : many}`;
const COLUMNS = [
  { id: 'day', label: 'Date', kind: 'day', get: row => row.day, render: row => formatDay(dayText(row.day)) }, { id: 'kind', label: 'What', kind: 'text', get: row => TRADE_KINDS[row.kind] }, { id: 'name', label: 'Holding', kind: 'text', get: row => (['charge', 'deposit', 'withdraw'].includes(row.kind) ? '' : row.unknown ? row.said : row.name), render: (row, value) => (row.unknown ? <span className="ms-warn">{value}, not found</span> : value) },
  { id: 'qty', label: 'Quantity', kind: 'number', digits: 4, get: row => (['charge', 'deposit', 'withdraw'].includes(row.kind) ? null : row.qty), render: (row, value) => (value === null ? NONE : Number(value.toFixed(4)).toLocaleString('en-IN', { maximumFractionDigits: 4 })) }, { id: 'price', label: 'Price', kind: 'number', digits: 2, get: row => row.price }, { id: 'charges', label: 'Charges', kind: 'number', digits: 2, get: row => row.charges },
  { id: 'account', label: 'Account', kind: 'text', get: row => row.account }, { id: 'held', label: '', kind: 'text', get: row => (row.held ? 'Already here' : row.fills > 1 ? `${row.fills} fills joined` : '') },
];

/** Shows what a file holds before anything is kept. */
export function ImportFile({ accounts, onClose }) {
  const { notify } = useMarketB(), [seen, setSeen] = useState(null), [problem, setProblem] = useState(null), [busy, setBusy] = useState(false), [locked, setLocked] = useState(null), [options, setOptions] = useState({ account: accounts[0] ?? 'Main', join: true, charges: 'none' });
  const work = (promise, then) => { setBusy(true); setProblem(null); promise.then(then, setProblem).finally(() => setBusy(false)); };
  const openAs = (file, text) => send('/portfolio/open', { name: file.name, text, account: options.account });
  /** A statement is opened here. Its password is used once and forgotten. */
  const statement = (file, password) => work(file.arrayBuffer().then(bytes => readStatement(bytes, password)).then(found => openAs(file, JSON.stringify(found)), error => { if (error.needsPassword) setLocked(file); throw error; }), result => { setLocked(null); setSeen(result); });
  const choose = event => { const file = event.target.files[0]; if (!file) return; setSeen(null); setLocked(null); if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') statement(file); else work(file.text().then(text => openAs(file, text)), setSeen); };
  const change = patch => { const next = { ...options, ...patch }; setOptions(next); work(send('/portfolio/preview', { id: seen.id, ...next }), setSeen); };
  const take = () => work(send('/portfolio/import', { id: seen.id, ...options }), result => { notify(`Added ${plural(result.rows, 'row')}. You can take them back under Trades > Imports`); reload('/portfolio/imports'); reloadAll('/docs/'); onClose(); });
  const lists = seen?.lists, extras = lists ? [[lists.stocks, 'stock'], [lists.funds, 'fund'], [lists.others, 'currency pair or coin', 'currency pairs and coins'], [lists.notes, 'note']].filter(([count]) => count).map(item => plural(...item)) : [], nothing = seen && !seen.fresh && !extras.length;
  const accountField = <label>Account <input type="text" maxLength={40} defaultValue={options.account} onBlur={event => { if (event.target.value !== options.account) change({ account: event.target.value }); }} /></label>, about = seen?.statement;
  return <Dialog title="Import trades" wide onClose={onClose}>
    <p>Takes your broker&apos;s tradebook as CSV, the mutual fund statement of CAMS and KFintech as PDF, and the files from Settings &gt; Market records. Nothing is kept until you say so.</p>
    <details><summary>How to get your trades from Zerodha</summary><ol className="mb-steps"><li>In Zerodha Console, open <strong>Reports &gt; Tradebook</strong>.</li><li>Choose the segment, for example <strong>Equity</strong>, and at most 365 days. Get one file for each year since you started.</li><li>Download it as <strong>CSV</strong>, not XLSX, and choose the files here one by one, the oldest first. Trades that are already here are skipped.</li></ol></details>
    <details><summary>How to get all your mutual funds in one file</summary><ol className="mb-steps"><li>Open <strong>camsonline.com</strong> and find the consolidated account statement of CAMS and KFintech.</li><li>Choose <strong>Detailed</strong>, a period that starts before your first purchase, and <strong>with zero balance folios</strong>.</li><li>Enter the email address your funds have, and choose a password for the file.</li><li>The PDF comes by email. Choose it here.</li></ol></details>
    <div className="mb-tools"><input type="file" aria-label="File to import" accept=".csv,.txt,.json,.pdf,text/csv,application/json,application/pdf" disabled={busy} onChange={choose} />{busy && <span className="ms-quiet">Reading</span>}</div>
    {problem && <Problem error={problem} />}
    {locked && <form className="mb-tools" onSubmit={event => { event.preventDefault(); statement(locked, new FormData(event.target).get('password')); }}><label>Password of the file <input type="password" name="password" autoComplete="off" autoFocus required /></label><button type="submit" disabled={busy}>Open it</button><span className="ms-note">Used here once, and not kept.</span></form>}
    {seen && <>
      <p><strong>{seen.name}</strong> is {WHAT[seen.what]}. {seen.count > 0 ? `It holds ${plural(seen.count, 'row')} for ${seen.accounts.join(', ')}. ` : ''}{seen.held > 0 && `${plural(seen.held, 'row is', 'rows are')} here already and will be left out. `}{extras.length > 0 && `It also brings ${extras.join(', ')}, as lists and notes of their own. `}{seen.prices > 0 && `${plural(seen.prices, 'typed price')} will be used where no source has one. `}{seen.what === 'workspace' && 'Its price archive is not needed here, because Market(Desktop) keeps its own. '}{lists?.cashPlan && 'The cash plan stays on the public page. '}</p>
      {seen.headers && <><fieldset className="mb-pick mb-map"><legend>Which column holds what</legend>{FIELDS.map(([id, label]) => <label key={id}>{label} <select value={seen.map[id] ?? ''} onChange={event => change({ map: { ...options.map, [id]: event.target.value === '' ? null : Number(event.target.value) } })}><option value="">None</option>{seen.headers.map((name, index) => <option key={index} value={index}>{name || `Column ${index + 1}`}</option>)}</select></label>)}</fieldset>
        <div className="mb-tools">{accountField}
          <label>Dates are <select value={seen.order} onChange={event => change({ order: event.target.value })}><option value="DMY">day first, 31/12</option><option value="MDY">month first, 12/31</option></select></label>
          <label>If charges are missing <select value={options.charges} onChange={event => change({ charges: event.target.value })}><option value="none">there were none</option><option value="unknown">mark them as not known</option></select></label>
          <label><input type="checkbox" checked={options.join} onChange={event => change({ join: event.target.checked })} />Join the fills of one day</label></div></>}
      {about && <><p>{plural(about.funds, 'fund')} in {plural(about.folios, 'folio')}{about.from && `, ${formatDay(dayText(about.from))} to ${formatDay(dayText(about.to))}`}. {!about.warnings.length && !about.stray && 'Every unit balance printed on the statement was checked and adds up.'}{about.undone > 0 && ` Left out: ${plural(about.undone, 'transaction')} that the fund house reversed.`}{about.tax > 0 && ` Tax taken at source: Rs ${formatNumber(about.tax, 2)}. It is noted where it was taken.`}</p>
        {(about.warnings.length > 0 || about.stray > 0) && <details open><summary className="ms-warn">The units don&apos;t add up here, so a transaction may be missing or read wrongly</summary><ul>{about.warnings.map((item, index) => <li key={index}>{item.name}{item.day ? `, ${formatDay(dayText(item.day))}` : ', at the end'}{item.off === null ? ': no closing balance found' : `: off by ${formatNumber(item.off, 3)} units`}</li>)}{about.stray > 0 && <li>{plural(about.stray, 'fund')} without a readable name</li>}</ul></details>}
        {about.opening.length > 0 && <details open><summary className="ms-warn">The statement starts after your first purchase of {plural(about.opening.length, 'fund')}. Ask for one with an earlier start, or their units and cost will be wrong here</summary><ul>{about.opening.map((item, index) => <li key={index}>{item.name}: {formatNumber(item.units, 3)} units before it starts</li>)}</ul></details>}
        <div className="mb-tools">{accountField}</div></>}
      {seen.unknown.length > 0 && <p className="ms-warn">No source knows {seen.unknown.slice(0, 6).join(', ')}{seen.unknown.length > 6 ? ` and ${seen.unknown.length - 6} more` : ''}. {seen.unknown.length === 1 ? 'It comes in by name, and you can say later what it is.' : 'They come in by name, and you can say later what they are.'}</p>}
      {seen.short.length > 0 && <details open={seen.short.length < 4}><summary className="ms-warn">{plural(seen.short.length, 'sale has', 'sales have')} too few units before {seen.short.length === 1 ? 'it' : 'them'}. An earlier purchase, a bonus or a split is not in this file</summary><ul>{seen.short.map(text => <li key={text}>{text}</li>)}</ul></details>}
      {seen.left > 0 && <details><summary>{plural(seen.left, 'line')} left out</summary><ul>{seen.bad.map(row => <li key={row.row}>Line {row.row}: {row.why}</li>)}</ul></details>}
      {seen.rows.length > 0 ? <div className="mb-short"><Table label="What the file holds" file="import-preview" columns={COLUMNS} rows={seen.rows.map((row, index) => ({ ...row, id: undefined, holding: row.key, key: String(index) }))} toneOf={row => (row.unknown ? 'notice' : undefined)} /></div> : !extras.length && <Quiet>No trades in it.</Quiet>}
      {seen.count > seen.rows.length && <p className="ms-source">The first {seen.rows.length} of {seen.count}.</p>}
      <div className="mb-tools"><button type="button" disabled={busy || nothing} onClick={take}>{nothing ? 'Everything is here already' : seen.fresh ? `Add ${plural(seen.fresh, 'row')}` : 'Add these'}</button><button type="button" onClick={onClose}>Cancel</button></div>
    </>}
  </Dialog>;
}
