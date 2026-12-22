import React, { useState } from 'react';
import { call, reload, send, useData, useDoc } from '../client.js';
import { useMarketB } from '../context.js';
import { ago, dayText, formatBytes, formatDay, formatNumber, formatWhen } from '../format.js';
import { Loaded, Problem } from '../ui/Parts.jsx';
import { Table } from '../ui/Table.jsx';

const Box = ({ title, children }) => <section className="ms-box">{title && <h2>{title}</h2>}{children}</section>;
const useBusy = () => { const [busy, setBusy] = useState(null); const { notify } = useMarketB(); return [busy, (id, work, done) => { setBusy(id); work.then(result => { if (done) notify(typeof done === 'function' ? done(result) : done); }, error => notify(error.message)).finally(() => { setBusy(null); reload('/data'); }); }]; };

function Sources({ data, now }) {
  const state = row => (row.error ? row.error : row.ok ? 'OK' : 'Not asked yet');
  const columns = [{ id: 'label', label: 'Source', kind: 'text', get: row => row.label }, { id: 'use', label: 'Used for', kind: 'text', get: row => row.use }, { id: 'ok', label: 'Last answer', kind: 'time', get: row => row.ok, render: row => ago(row.ok, now) }, { id: 'calls', label: 'Calls today', kind: 'count', get: row => row.calls }, { id: 'state', label: 'State', kind: 'text', get: state, render: row => <span className={row.error ? 'ms-warn' : undefined}>{state(row)}</span> }];
  const used = Math.max(0, ...Object.values(data.limits).map(limit => limit.used));
  return <><Box><Table label="Sources" columns={columns} rows={data.sources.map(row => ({ ...row, key: row.id }))} /></Box>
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
    { id: 'last', label: 'Last run', kind: 'time', get: row => row.last?.finished, render: row => (row.running ? 'Running' : formatWhen(row.last?.finished, now)) }, { id: 'note', label: 'Result', kind: 'text', get: row => row.last?.note, render: row => <span className={row.last && !row.last.ok ? 'ms-warn' : undefined}>{!row.ready ? (data.token.state === 'ready' ? 'Waiting for the symbol list' : 'Waiting for your Upstox token') : row.last?.note ?? '–'}</span> },
    { id: 'next', label: 'Next', kind: 'time', get: row => row.next, render: row => formatWhen(row.next, now) }, { id: 'run', label: '', plain: true, get: () => null, render: row => <button type="button" disabled={!row.ready || row.running || busy === row.id} onClick={() => run(row.id, send(`/jobs/${row.id}/run`), result => (result?.ok ? `${row.label}: ${result.note || 'done'}` : `${row.label} failed: ${result?.note ?? ''}`))}>Run now</button> }];
  return <Box><Table label="Jobs" columns={columns} rows={data.jobs.map(row => ({ ...row, key: row.id }))} /></Box>;
}
function Gaps({ data, now }) {
  const [busy, run] = useBusy(), { backlog } = data;
  const columns = [{ id: 'symbol', label: 'Symbol', kind: 'text', get: row => row.symbol }, { id: 'last', label: 'Prices until', kind: 'day', get: row => row.last }, { id: 'error', label: 'Why', kind: 'text', get: row => row.error ?? 'Waiting its turn' }, { id: 'tried', label: 'Last tried', kind: 'time', get: row => row.tried, render: row => ago(row.tried, now) },
    { id: 'fill', label: '', plain: true, get: () => null, render: row => <button type="button" disabled={busy === row.key} onClick={() => run(row.key, send('/fill', { key: row.key }), `${row.symbol} is up to date`)}>Fill now</button> }];
  return <><Box title="Daily price history"><p>{formatNumber(backlog.complete ?? 0, 0)} symbols are complete{backlog.first ? `, the oldest since ${dayText(backlog.first).slice(0, 4)}` : ''}. {backlog.running ? `${formatNumber(backlog.left, 0)} of ${formatNumber(backlog.total, 0)} are still being fetched in the background.` : ''}</p></Box>
    <Box title="Missing days"><Table label="Gaps" columns={columns} rows={data.gaps} empty="No gaps." /></Box></>;
}
function Backup({ data, now }) {
  const [busy, run] = useBusy(), [sure, setSure] = useState(null);
  const columns = [{ id: 'name', label: 'Copy', kind: 'text', get: row => row.name }, { id: 't', label: 'Made', kind: 'time', get: row => row.t, render: row => formatWhen(row.t, now) }, { id: 'bytes', label: 'Size', kind: 'count', get: row => row.bytes, render: row => formatBytes(row.bytes) },
    { id: 'restore', label: '', plain: true, get: () => null, render: row => (sure === row.name ? <span className="mb-tools">Replace today's data with this copy? <button type="button" disabled={Boolean(busy)} onClick={() => run('restore', send('/restore', { name: row.name }).then(() => setSure(null)), 'Restored. Your data from before is kept beside it')}>Yes, restore</button><button type="button" onClick={() => setSure(null)}>No</button></span> : <button type="button" onClick={() => setSure(row.name)}>Restore</button>) }];
  return <Box title="Copies of everything you keep"><p>A copy is made every night at 23:45 IST. The newest 14 stay. They never contain your Upstox token.</p>
    <div className="mb-tools"><button type="button" disabled={busy === 'backup'} onClick={() => run('backup', send('/backup'), 'Backed up')}>{busy === 'backup' ? 'Backing up' : 'Back up now'}</button></div>
    <Table label="Backups" columns={columns} rows={data.backups.map(row => ({ ...row, key: row.name }))} empty="No copies yet." />
    <p className="ms-source">Data folder: {data.home}. Size: {formatBytes(data.size)}.</p></Box>;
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
  return <><Box title="Upstox token"><p><Token token={data.token} /></p>
    <form className="mb-form" onSubmit={submit}><label>Analytics Token <input type="password" value={text} autoComplete="off" spellCheck="false" onChange={event => setText(event.target.value)} /></label>
      <div className="mb-tools"><button type="submit" disabled={busy || text.trim().length < 20}>{busy ? 'Checking with Upstox' : 'Check and keep'}</button>{data.token.state !== 'missing' && <button type="button" onClick={() => call('DELETE', '/token').then(() => { notify('Token removed'); reload('/data'); }, setProblem)}>Remove it</button>}</div>{problem && <Problem error={problem} />}</form>
    <p className="ms-note">Make one in your Upstox account: Developer Apps, then Analytics. It can read market data and can't place orders. It is kept in a file only your Windows user can open, and goes nowhere but Upstox.</p></Box>
    <Box title="How long to keep"><div className="mb-form">{[['minutes', 'One-minute prices'], ['options', 'Option chains, every 5 minutes'], ['news', 'News']].map(([id, label]) => <label key={id}>{label} <select value={keep[id] ?? KEEP[id]} onChange={event => saveKeep({ ...KEEP, ...keep, [id]: Number(event.target.value) })}>{[30, 60, 90, 180, 365].map(days => <option key={days} value={days}>{days} days</option>)}</select></label>)}<p className="ms-note">Daily prices, NAVs and your own records stay for good.</p></div></Box>
    <Box title="Option chains to keep"><p>These are read every few seconds while NSE trades, also when no page is open.</p><fieldset className="mb-pick"><legend>Indices and shares</legend>{(unders?.unders ?? []).filter(row => /_INDEX\|/.test(row.key) || kept.includes(row.key)).map(row => <label key={row.key}><input type="checkbox" checked={kept.includes(row.key)} onChange={event => saveChains({ kept: event.target.checked ? [...kept, row.key].slice(0, 8) : kept.filter(key => key !== row.key) })} />{row.name}</label>)}</fieldset></Box></>;
}
const VIEWS = { sources: Sources, jobs: Jobs, gaps: Gaps, backup: Backup, settings: Settings };
export default function Data({ sub }) {
  const { now } = useMarketB(), state = useData('/data', { every: 10_000, on: 'job' }), View = VIEWS[sub];
  return <Loaded state={state} what="the state of your data">{data => <div className="ms-stack"><View data={data} now={now} /></div>}</Loaded>;
}
