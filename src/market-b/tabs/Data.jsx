import React, { useState } from 'react';
import { useSettings } from '../../context/SettingsContext.jsx';
import { addressOf, MARKET_B_TABS } from '../registry.js';
import { call, reload, reloadAll, send, useData, useDoc, useDocs } from '../client.js';
import { useMarketB } from '../context.js';
import { ago, dayText, formatBytes, formatDay, formatNumber, formatWhen } from '../format.js';
import { Loaded, Problem } from '../ui/Parts.jsx';
import { Table } from '../ui/Table.jsx';

const Box = ({ title, children }) => <section className="ms-box">{title && <h2>{title}</h2>}{children}</section>;
const useBusy = () => { const [busy, setBusy] = useState(null); const { notify } = useMarketB(); return [busy, (id, work, done) => { setBusy(id); work.then(result => { if (done) notify(typeof done === 'function' ? done(result) : done); }, error => notify(error.message)).finally(() => { setBusy(null); reload('/data'); }); }]; };

/** For each kind of data: who brings it now, and who takes over when that one stops. */
function InUse() {
  const state = useData('/in-use', { every: 30_000, on: 'board world job' });
  const columns = [{ id: 'what', label: 'Data', kind: 'text', get: row => row.what }, { id: 'now', label: 'In use now', kind: 'text', get: row => row.names[row.at], render: (row, value) => <span className={row.at ? 'mb-wrap ms-warn' : 'mb-wrap'}>{value}</span> },
    { id: 'next', label: 'If that stops', kind: 'text', get: row => row.names.slice(row.at + 1).join(', then ').replaceAll(', then What', ', then what') || 'Nothing after this one', render: (row, value) => <span className="mb-wrap">{value}</span> }, { id: 'problem', label: 'Why not the one before', kind: 'text', get: row => row.problem, render: (row, value) => <span className="mb-wrap">{value ?? ''}</span> }];
  return <Box title="If something stops"><Loaded state={state} what="who is in use">{rows => <Table label="Who is in use" file="in-use" columns={columns} rows={rows.map(row => ({ ...row, key: row.what }))} />}</Loaded>
    <p className="ms-source">The next one takes over by itself, and the first one is asked again each time. This program asks every source directly. Nothing goes through Claude or its connectors, so a plan that ends or a connector that is down changes nothing here.</p></Box>;
}
function Sources({ data, now }) {
  const state = row => (row.error ? row.error : row.ok ? 'OK' : 'Not asked yet');
  const columns = [{ id: 'label', label: 'Source', kind: 'text', get: row => row.label }, { id: 'use', label: 'Used for', kind: 'text', get: row => row.use }, { id: 'ok', label: 'Last answer', kind: 'time', get: row => row.ok, render: row => ago(row.ok, now) }, { id: 'calls', label: 'Calls today', kind: 'count', get: row => row.calls }, { id: 'state', label: 'State', kind: 'text', get: state, render: row => <span className={row.error ? 'ms-warn' : undefined}>{state(row)}</span> }];
  const used = Math.max(0, ...Object.values(data.limits).map(limit => limit.used));
  return <><InUse /><Box title="All sources"><Table label="Sources" file="sources" columns={columns} rows={data.sources.map(row => ({ ...row, key: row.id }))} /></Box>
    <Box title="Upstox"><dl className="mb-facts"><div><dt>Token</dt><dd><Token token={data.token} /></dd></div><div><dt>Live stream</dt><dd>{{ live: `Live, following ${formatNumber(data.stream.keys, 0)} symbols`, connecting: 'Connecting', reconnecting: 'Reconnecting', resting: 'Resting', off: 'Off' }[data.stream.state]}{data.stream.message && `. ${data.stream.message}`}</dd></div>
      <div><dt>Of the busiest limit</dt><dd>{formatNumber(used * 100, 0)}% used</dd></div>{data.stream.state === 'live' && data.stream.delay !== null && <div><dt>Delay to this PC</dt><dd>{formatNumber(data.stream.delay, 0)} ms</dd></div>}</dl></Box></>;
}
function Token({ token }) {
  if (token.state === 'ready') return <>{token.renewSoon ? 'Works, but ends soon' : 'Works'}{token.expires && ` until ${formatDay(new Date(token.expires).toISOString().slice(0, 10))}`}</>;
  return { missing: 'Not added yet. Data > Settings', expired: 'Ended. Add a new one in Data > Settings', refused: 'Refused by Upstox. Add a new one in Data > Settings' }[token.state];
}
function Jobs({ data, now }) {
  const [busy, run] = useBusy();
  const columns = [{ id: 'label', label: 'Job', kind: 'text', get: row => row.label }, { id: 'at', label: 'Times, IST', kind: 'text', get: row => row.at.join(', ') + (row.days === 'trading' ? ', trading days' : '') },
    { id: 'last', label: 'Last run', kind: 'time', get: row => row.last?.finished, render: row => (row.running ? 'Running' : formatWhen(row.last?.finished, now)) }, { id: 'note', label: 'Result', kind: 'text', get: row => row.last?.note, render: row => <span className={row.last && !row.last.ok ? 'ms-warn' : undefined}>{!row.ready && row.why ? row.why : !row.ready ? (data.token.state === 'ready' ? 'Waiting for the symbol list' : 'Waiting for your Upstox token') : row.last?.note ?? '–'}</span> },
    { id: 'next', label: 'Next', kind: 'time', get: row => row.next, render: row => formatWhen(row.next, now) }, { id: 'run', label: '', plain: true, get: () => null, render: row => <button type="button" disabled={!row.ready || row.running || busy === row.id} onClick={() => run(row.id, send(`/jobs/${row.id}/run`), result => (result?.ok ? `${row.label}: ${result.note || 'done'}` : `${row.label} failed: ${result?.note ?? ''}`))}>Run now</button> }];
  return <Box><Table label="Jobs" file="jobs" columns={columns} rows={data.jobs.map(row => ({ ...row, key: row.id }))} /></Box>;
}
function Gaps({ data, now }) {
  const [busy, run] = useBusy(), { backlog } = data;
  const columns = [{ id: 'symbol', label: 'Symbol', kind: 'text', get: row => row.symbol }, { id: 'last', label: 'Prices until', kind: 'day', get: row => row.last }, { id: 'error', label: 'Why', kind: 'text', get: row => row.error ?? 'Waiting its turn' }, { id: 'tried', label: 'Last tried', kind: 'time', get: row => row.tried, render: row => ago(row.tried, now) },
    { id: 'fill', label: '', plain: true, get: () => null, render: row => <button type="button" disabled={busy === row.key} onClick={() => run(row.key, send('/fill', { key: row.key }), `${row.symbol} is up to date`)}>Fill now</button> }];
  return <><Box title="Daily price history"><p>{formatNumber(backlog.complete ?? 0, 0)} symbols are complete{backlog.first ? `, the oldest since ${dayText(backlog.first).slice(0, 4)}` : ''}. {backlog.running ? `${formatNumber(backlog.left, 0)} of ${formatNumber(backlog.total, 0)} are still being fetched in the background.` : ''}</p></Box>
    <Box title="Missing days"><Table label="Gaps" file="gaps" columns={columns} rows={data.gaps} empty="No gaps." /></Box></>;
}
const USUAL = { at: '18:50', kind: 'csv', tables: [] };
function Export() {
  const [busy, run] = useBusy(), state = useData('/exports', { on: 'job doc' }), { notify } = useMarketB(), [problem, setProblem] = useState(null), [left, setLeft] = useState([]), [chosen, saveChosen] = useDoc('settings', 'exports', USUAL);
  const data = { ...USUAL, ...chosen }, keep = patch => saveChosen({ at: data.at, kind: data.kind, tables: data.tables, ...patch });
  const save = () => call('GET', '/setup').then(file => { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' })); link.download = `market-b-setup-${file.made.slice(0, 10)}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10_000); }, setProblem);
  const load = event => { const file = event.target.files[0], box = event.target; if (file) file.text().then(text => send('/setup', { text })).then(result => { setProblem(null); setLeft(result.left); notify(`Took in ${result.kept} settings and ${result.alerts} alerts`); reloadAll('/'); }, setProblem).finally(() => { box.value = ''; }); };
  return <Loaded state={state} what="your exports">{({ choices, days, folder }) => { const groups = [...new Set(choices.map(item => item.group))]; return <>
    <Box title="Tables to files, every trading day"><div className="mb-tools"><label>At <input type="time" value={data.at} onChange={event => { if (event.target.value) keep({ at: event.target.value }); }} /> IST</label><label>As <select value={data.kind} onChange={event => keep({ kind: event.target.value })}><option value="csv">CSV</option><option value="json">JSON</option></select></label><button type="button" disabled={!data.tables.length || Boolean(busy)} onClick={() => run('write', send('/exports').then(result => { reload('/exports'); return result; }), result => `Written: ${result.note}`)}>{busy ? 'Writing' : 'Write them now'}</button></div>
      {groups.map(group => <fieldset key={group} className="mb-pick"><legend>{group}</legend>{choices.filter(item => item.group === group).map(item => <label key={item.id}><input type="checkbox" checked={data.tables.includes(item.id)} onChange={event => keep({ tables: event.target.checked ? [...data.tables, item.id] : data.tables.filter(id => id !== item.id) })} />{item.label}</label>)}</fieldset>)}
      <p className="ms-source">{data.tables.length ? '' : 'Nothing chosen, so nothing is written. '}Each day gets its own folder in {folder}. A day the PC was off is written at the next start, with the figures of that moment. To export any single table, use Export under it.</p>
      {days.length > 0 && <div className="mb-short"><Table label="Written days" file="exports" columns={[{ id: 'day', label: 'Day', kind: 'text', get: row => row.day, render: row => formatDay(row.day) }, { id: 'files', label: 'Files', kind: 'count', get: row => row.files }, { id: 'bytes', label: 'Size', kind: 'count', get: row => row.bytes, render: row => formatBytes(row.bytes) }]} rows={days.map(row => ({ ...row, key: row.day }))} /></div>}</Box>
    <Box title="Your set-up as one file"><p>Layouts, lists, columns, colours, scans, alerts, goals, notes and settings. Your token, trades and prices are not in it.</p><div className="mb-tools"><button type="button" onClick={save}>Save it</button><label className="mb-inline">Load one <input type="file" accept=".json,application/json" onChange={load} /></label></div>
      {problem && <Problem error={problem} />}{left.length > 0 && <><p className="ms-warn">{left.length} left out:</p><ul>{left.map(text => <li key={text}>{text}</li>)}</ul></>}<p className="ms-source">Loading a file replaces what has the same name and leaves the rest alone.</p></Box></>; }}</Loaded>;
}
function Backup({ data, now }) {
  const { go } = useMarketB(), [busy, run] = useBusy(), [sure, setSure] = useState(null);
  const columns = [{ id: 'name', label: 'Copy', kind: 'text', get: row => row.name }, { id: 't', label: 'Made', kind: 'time', get: row => row.t, render: row => formatWhen(row.t, now) }, { id: 'bytes', label: 'Size', kind: 'count', get: row => row.bytes, render: row => formatBytes(row.bytes) },
    { id: 'restore', label: '', plain: true, get: () => null, render: row => (sure === row.name ? <span className="mb-tools">Replace today's data with this copy? <button type="button" disabled={Boolean(busy)} onClick={() => run('restore', send('/restore', { name: row.name }).then(() => setSure(null)), 'Restored. Your data from before is kept beside it')}>Yes, restore</button><button type="button" onClick={() => setSure(null)}>No</button></span> : <button type="button" onClick={() => setSure(row.name)}>Restore</button>) }];
  return <Box title="Copies of everything you keep"><p>A copy is made every night at 23:45 IST. The newest 14 stay. They never contain your Upstox token. To move to another PC, put a copy into the backups folder there. It then shows up in this list.</p>
    <div className="mb-tools"><button type="button" disabled={busy === 'backup'} onClick={() => run('backup', send('/backup'), 'Backed up')}>{busy === 'backup' ? 'Backing up' : 'Back up now'}</button></div>
    <Table label="Backups" file="backups" columns={columns} rows={data.backups.map(row => ({ ...row, key: row.name }))} empty="No copies yet." />
    <div className="mb-tools"><button type="button" onClick={() => go({ tab: 'portfolio', sub: 'holdings', item: 'import' })}>Import from Settings &gt; Market records</button></div>
    <p className="ms-source">Data folder: {data.home}. Size: {formatBytes(data.size)}{data.room?.free ? `, with ${formatBytes(data.room.free)} free` : ''}.</p></Box>;
}
const WHAT = { stocks: 'Stocks', funds: 'Funds', scan: 'Scan', layout: 'Layout' };
/** Lists from one public text file, and the text to put your own there. Nothing leaves this PC by itself. */
function Shared() {
  const [busy, run] = useBusy(), state = useData('/shared', { on: 'doc' }), own = { list: useDocs('list'), scan: useDocs('scan'), layout: useDocs('layout').filter(layout => layout.panels) }, [chosen, setChosen] = useState([]), [made, setMade] = useState(null), { notify } = useMarketB();
  const inside = row => (row.kind === 'scan' ? row.rule : row.kind === 'layout' ? `${row.panels.length} panels` : row.items.join(', ')) + (row.missing?.length ? `. Not known here: ${row.missing.join(', ')}` : '');
  const columns = [{ id: 'kind', label: 'What', kind: 'text', get: row => (row.screen ? 'Screen' : WHAT[row.kind]) }, { id: 'name', label: 'Name', kind: 'text', get: row => row.name }, { id: 'inside', label: 'Inside', kind: 'text', get: inside, render: row => <span className="mb-wrap">{inside(row)}{row.problem && <span className="ms-warn">. {row.problem}</span>}</span> },
    { id: 'add', label: '', plain: true, get: () => null, render: row => (row.have ? 'You have it' : <button type="button" disabled={Boolean(row.problem) || row.items?.length === 0 || busy === row.key} onClick={() => run(row.key, send('/shared/add', { kind: row.kind, name: row.name }).then(result => { reloadAll('/docs/'); reload('/shared'); return result; }), result => `Added ${result.name}`)}>Add a copy</button>) }];
  const pick = (id, on) => { setMade(null); setChosen(on ? [...chosen, id] : chosen.filter(item => item !== id)); };
  const copy = () => navigator.clipboard.writeText(made.text).then(() => notify('Copied'), () => notify('Select the text and press Ctrl+C'));
  return <><Loaded state={state} what="the shared lists">{({ rows, page }) => <Box title="Shared with you"><p>From one text file that anyone can read. Adding makes a copy here, and nothing you have is replaced.</p>
    <Table label="Shared lists" file="shared" columns={columns} rows={rows.map(row => ({ ...row, key: row.kind + '|' + row.name }))} empty="Nothing is shared yet." />
    <div className="mb-tools"><button type="button" disabled={state.busy} onClick={() => reload('/shared')}>Look again</button><a className="ms-button" href={page} target="_blank" rel="noreferrer">Open the file on GitHub</a></div><p className="ms-source">A change in the file shows here after up to five minutes.</p></Box>}</Loaded>
    <Box title="Share something of yours"><p>Choose what to share and copy the text. Then whoever looks after the file pastes it there. It holds names, rules and the places of panels, never amounts, trades or notes. Anyone can read it, so check the names of your lists first.</p>
      {[['list', 'Lists'], ['scan', 'Scans and screens'], ['layout', 'Layouts']].map(([kind, label]) => own[kind].length > 0 && <fieldset key={kind} className="mb-pick"><legend>{label}</legend>{own[kind].map(doc => <label key={doc.id}><input type="checkbox" checked={chosen.includes(kind + '|' + doc.id)} onChange={event => pick(kind + '|' + doc.id, event.target.checked)} />{doc.name}</label>)}</fieldset>)}
      <div className="mb-tools"><button type="button" disabled={!chosen.length || busy === 'text'} onClick={() => run('text', send('/shared/text', { chosen }).then(setMade))}>Show the text</button>{made?.text && <button type="button" onClick={copy}>Copy it</button>}</div>
      {made && <>{made.text ? <textarea className="mb-share" aria-label="Text to share" readOnly rows={10} value={made.text} onFocus={event => event.target.select()} /> : <p className="ms-warn">None of that can be shared.</p>}{made.left.length > 0 && <><p className="ms-note">Left out:</p><ul>{made.left.map(text => <li key={text}>{text}</li>)}</ul></>}</>}</Box></>;
}
const PAGES = MARKET_B_TABS.flatMap(tab => (tab.subs.length ? tab.subs.map(sub => [addressOf({ tab: tab.id, sub: sub.id }), `${tab.label}: ${sub.label}`]) : [[addressOf({ tab: tab.id }), tab.label]]));
const ORDER = [['rates', 'Currency', [['frankfurter', 'Frankfurter'], ['er-api', 'ExchangeRate-API'], ['currency-api-pages', 'Currency API']]], ['metals', 'Metals', [['gold-api', 'gold-api'], ['currency-api-pages', 'Currency API, once a day']]], ['crypto', 'Coins', [['binance-data', 'Binance'], ['coinbase', 'Coinbase']]], ['news', 'News, read through', [['feedr', 'Feedr'], ['rss2json', 'rss2json']]]];
const THEMES = [['dark', 'Dark'], ['light', 'Light']], NO_KEYS = { own: [] }, SPEED = { scans: 1, options: 5 }, LOOK = { tight: false };
/** How it looks, which keys do what, how often it asks, and whom first. */
function Yours() {
  const { settings, updateSettings } = useSettings(), [look, saveLook] = useDoc('settings', 'look', LOOK), [keys, saveKeys] = useDoc('settings', 'keys', NO_KEYS), [speed, saveSpeed] = useDoc('settings', 'speed', SPEED), [order, saveOrder] = useDoc('settings', 'order', null), [fresh, setFresh] = useState({ key: '', to: PAGES[0][0] });
  const own = keys.own ?? [], letter = fresh.key.toLowerCase(), taken = own.some(item => item.key === letter);
  return <><div className="mb-halves"><Box title="Look"><div className="mb-form"><label>Theme <select value={settings.theme ?? 'dark'} onChange={event => updateSettings({ ...settings, theme: event.target.value })}>{THEMES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label>Rows <select value={look.tight ? 'tight' : 'usual'} onChange={event => saveLook({ tight: event.target.value === 'tight' })}><option value="usual">Usual height</option><option value="tight">Tight, a third more on screen</option></select></label></div></Box>
    <Box title="Speed"><div className="mb-form"><label>All prices for scans <select value={speed.scans ?? 1} onChange={event => saveSpeed({ ...SPEED, ...speed, scans: Number(event.target.value) })}>{[1, 2, 5, 10].map(value => <option key={value} value={value}>every {value === 1 ? 'minute' : value + ' minutes'}</option>)}</select></label><label>Option chain on screen <select value={speed.options ?? 5} onChange={event => saveSpeed({ ...SPEED, ...speed, options: Number(event.target.value) })}>{[5, 10, 15, 30].map(value => <option key={value} value={value}>every {value} seconds</option>)}</select></label></div><p className="ms-note">Prices on your lists come over the live line, so they need no setting. Without a token, scans run every 3 minutes at most.</p></Box></div>
    <div className="mb-halves"><Box title="Keys of your own"><p>A letter opens a page while you aren&apos;t typing. / finds, 1 to 9 open the tabs and ? lists all keys.</p>{own.length > 0 && <ul className="mb-list mb-keys">{own.map(item => <li key={item.key} className="mb-tools"><kbd>{item.key}</kbd> {PAGES.find(([to]) => to === item.to)?.[1] ?? 'A page that is gone'} <button type="button" onClick={() => saveKeys({ own: own.filter(other => other.key !== item.key) })}>Remove</button></li>)}</ul>}
      <form className="mb-tools" onSubmit={event => { event.preventDefault(); saveKeys({ own: [...own, { key: letter, to: fresh.to }] }); setFresh({ ...fresh, key: '' }); }}><input type="text" className="mb-short-input" aria-label="Letter" placeholder="Letter" maxLength={1} value={fresh.key} onChange={event => setFresh({ ...fresh, key: event.target.value })} /><select aria-label="Page it opens" value={fresh.to} onChange={event => setFresh({ ...fresh, to: event.target.value })}>{PAGES.map(([to, name]) => <option key={to} value={to}>{name}</option>)}</select><button type="submit" disabled={!/^[a-z]$/.test(letter) || taken}>{taken ? 'Already used' : 'Add the key'}</button></form></Box>
    <Box title="Whom to ask first"><div className="mb-form">{ORDER.map(([id, label, choices]) => <label key={id}>{label} <select value={order?.[id] ?? choices[0][0]} onChange={event => saveOrder({ ...order, [id]: event.target.value })}>{choices.map(([source, name]) => <option key={source} value={source}>{name}</option>)}</select></label>)}</div><p className="ms-note">If the first one fails, the next takes over by itself. Shares, options and world prices come from Upstox. Without a token, or while Upstox is down, NSE&apos;s own service brings what it has. Data &gt; Sources shows who is in use.</p></Box></div></>;
}
const KEEP = { minutes: 90, options: 60, news: 90 };
function Settings({ data }) {
  const { notify } = useMarketB(), [text, setText] = useState(''), [problem, setProblem] = useState(null), [busy, setBusy] = useState(false);
  const [keep, saveKeep] = useDoc('settings', 'keep', KEEP), [chains, saveChains] = useDoc('settings', 'options', null), unders = useData('/options').data;
  const kept = chains?.kept ?? unders?.kept ?? [];
  const submit = event => {
    event.preventDefault(); setBusy(true); setProblem(null);
    call('PUT', '/token', { token: text }).then(() => { setText(''); notify('Your token works'); reload('/data'); }, setProblem).finally(() => setBusy(false));
  };
  return <><Yours /><Box title="Upstox token"><p><Token token={data.token} /></p>
    <form className="mb-form" onSubmit={submit}><label>Analytics Token <input type="password" value={text} autoComplete="off" spellCheck="false" onChange={event => setText(event.target.value)} /></label>
      <div className="mb-tools"><button type="submit" disabled={busy || text.trim().length < 20}>{busy ? 'Checking with Upstox' : 'Check and keep'}</button>{data.token.state !== 'missing' && <button type="button" onClick={() => call('DELETE', '/token').then(() => { notify('Token removed'); reload('/data'); }, setProblem)}>Remove it</button>}</div>{problem && <Problem error={problem} />}</form>
    <p className="ms-note">Make one in your Upstox account: Developer Apps, then Analytics. It can read market data and can't place orders. It is kept in a file only your Windows user can open, and goes nowhere but Upstox.</p></Box>
    <Box title="How long to keep"><div className="mb-form">{[['minutes', 'One-minute prices'], ['options', 'Option chains, every 5 minutes'], ['news', 'News']].map(([id, label]) => <label key={id}>{label} <select value={keep[id] ?? KEEP[id]} onChange={event => saveKeep({ ...KEEP, ...keep, [id]: Number(event.target.value) })}>{[30, 60, 90, 180, 365].map(days => <option key={days} value={days}>{days} days</option>)}</select></label>)}<p className="ms-note">Daily prices, NAVs and your own records stay for good.</p></div></Box>
    <Box title="Option chains to keep"><p>These are read every few seconds while NSE trades, also when no page is open.</p><fieldset className="mb-pick"><legend>Indices and shares</legend>{(unders?.unders ?? []).filter(row => /_INDEX\|/.test(row.key) || kept.includes(row.key)).map(row => <label key={row.key}><input type="checkbox" checked={kept.includes(row.key)} onChange={event => saveChains({ kept: event.target.checked ? [...kept, row.key].slice(0, 8) : kept.filter(key => key !== row.key) })} />{row.name}</label>)}</fieldset></Box></>;
}
const VIEWS = { sources: Sources, jobs: Jobs, gaps: Gaps, export: Export, shared: Shared, backup: Backup, settings: Settings };
export default function Data({ sub }) {
  const { now } = useMarketB(), state = useData('/data', { every: 10_000, on: 'job' }), View = VIEWS[sub];
  return <Loaded state={state} what="the state of your data">{data => <div className="ms-stack"><View data={data} now={now} /></div>}</Loaded>;
}
