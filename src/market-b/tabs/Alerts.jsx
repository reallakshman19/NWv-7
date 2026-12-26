import React, { useState } from 'react';
import { call, freshId, query, reload, send, useData, useDocs } from '../client.js';
import { useMarketB } from '../context.js';
import { readDraft } from '../address.js';
import { formatWhen } from '../format.js';
import { inWords, read } from '../rules.js';
import { chime, popup, popupState } from '../sound.js';
import { ExportButtons } from '../ui/ExportButtons.jsx';
import { Dialog, Facts, Loaded, Problem, Quiet, Toggle } from '../ui/Parts.jsx';
import { RuleEditor } from '../ui/RuleEditor.jsx';
import { Search } from '../ui/Search.jsx';
import { Table } from '../ui/Table.jsx';

const REPEATS = { once: 'Once', daily: 'Once a day', every: 'Every time' };
const nameOf = key => key?.split('|')[1] ?? '';

function AlertForm({ start, onClose }) {
  const lists = useDocs('list'), scans = useData('/scans').data?.scans ?? [];
  const [draft, setDraft] = useState(start), [problem, setProblem] = useState(null);
  const names = useData(draft.scope === 'symbol' && draft.target ? query('/about', { keys: [draft.target] }) : null).data;
  const set = patch => { setDraft({ ...draft, ...patch }); setProblem(null); };
  const scope = next => set({ scope: next, target: next === 'list' ? 'holdings' : next === 'scan' ? scans[0]?.id : next === 'news' ? '' : next === 'ipo' ? 'all' : null, symbol: null, ...(['scan', 'news'].includes(next) ? { repeat: 'every' } : next === 'ipo' ? { repeat: 'daily' } : {}) });
  const ruled = ['symbol', 'list'].includes(draft.scope), broken = ruled && Boolean(read(draft.rule).error), ipos = useData(draft.scope === 'ipo' ? '/ipos' : null).data ?? [];
  const phone = useData('/phone').data;
  const keep = event => {
    event.preventDefault();
    call('PUT', '/alerts/' + (draft.id ?? freshId('alert')), draft).then(() => { reload('/alerts'); onClose(); }, error => setProblem(error));
  };
  return <Dialog title={draft.id ? 'Change the alert' : 'New alert'} onClose={onClose} wide><form className="mb-form" onSubmit={keep}>
    <label>Watch <select value={draft.scope} onChange={event => scope(event.target.value)}><option value="symbol">One symbol</option><option value="list">Everything on a list</option><option value="scan">New hits in a scan or screen</option><option value="news">Headlines with certain words</option><option value="ipo">The last day of an IPO</option></select></label>
    {draft.scope === 'symbol' && <div className="mb-row"><span>Symbol</span>{draft.target ? <span className="mb-tools"><strong>{draft.symbol ?? names?.rows[0]?.i.symbol ?? nameOf(draft.target)}</strong><button type="button" onClick={() => set({ target: null, symbol: null })}>Choose another</button></span> : <Search autoFocus onPick={item => set({ target: item.key, symbol: item.symbol })} />}</div>}
    {draft.scope === 'list' && <label>List <select value={draft.target ?? ''} onChange={event => set({ target: event.target.value })}><option value="holdings">What I own</option>{lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}</select></label>}
    {draft.scope === 'scan' && <label>Scan <select value={draft.target ?? ''} onChange={event => set({ target: event.target.value })}>{scans.map(scan => <option key={scan.id} value={scan.id}>{scan.name}</option>)}</select></label>}
    {draft.scope === 'news' && <><label>Words <input type="text" value={draft.target ?? ''} maxLength={80} placeholder="consumer price" onChange={event => set({ target: event.target.value })} /></label><label className="ms-switch"><input type="checkbox" checked={Boolean(draft.official)} onChange={event => set({ official: event.target.checked })} />Official releases only</label></>}
    {draft.scope === 'ipo' && <label>IPO <select value={draft.target ?? 'all'} onChange={event => set({ target: event.target.value })}><option value="all">Any IPO</option>{ipos.filter(issue => issue.status !== 'listed' && issue.status !== 'closed').map(issue => <option key={issue.id} value={issue.id}>{issue.name}</option>)}</select></label>}
    {ruled && <RuleEditor label="Alert rule" value={draft.rule} onChange={rule => set({ rule })} />}
    <label>Fire <select value={draft.repeat} onChange={event => set({ repeat: event.target.value })}>{Object.entries(REPEATS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
    <label>Name <input type="text" value={draft.name ?? ''} maxLength={120} placeholder="Optional" onChange={event => set({ name: event.target.value })} /></label>
    <label className="ms-switch"><input type="checkbox" checked={draft.sound !== false} onChange={event => set({ sound: event.target.checked })} />Play a sound</label>
    {phone?.on && <label className="ms-switch"><input type="checkbox" checked={draft.phone !== false} onChange={event => set({ phone: event.target.checked })} />Send it to my phone</label>}
    {ruled && <p className="ms-note">An alert fires when its rule becomes true. If the rule is true already, it waits until the rule has been false once.</p>}
    {problem && <Problem error={problem} />}
    <button type="submit" disabled={!draft.target || broken}>{draft.id ? 'Keep changes' : 'Add the alert'}</button>
  </form></Dialog>;
}

function Rules({ item }) {
  const { groups, now } = useMarketB(), state = useData('/alerts', { on: 'alert doc' }), lists = useDocs('list'), scans = useData('/scans').data?.scans ?? [];
  const fresh = { scope: 'symbol', target: groups.A, rule: 'PRICE > 100', repeat: 'once', name: '', sound: true };
  // Buttons on other pages open this one with the alert already filled in.
  const [editing, setEditing] = useState(() => { const draft = readDraft(item); return draft && { ...fresh, ...draft }; });
  const watched = [...new Set((state.data?.rules ?? []).filter(rule => rule.scope === 'symbol').map(rule => rule.target))].sort();
  const names = new Map((useData(watched.length ? query('/about', { keys: watched }) : null).data?.rows ?? []).map(row => [row.key, row.i.symbol]));
  const about = rule => (rule.scope === 'news' ? `${rule.official ? 'Official release' : 'Headline'} with "${rule.target}"` : rule.scope === 'ipo' ? 'An IPO closes today' : rule.scope === 'scan' ? `New hit in "${scans.find(scan => scan.id === rule.target)?.name ?? 'a deleted scan'}"` : `${rule.scope === 'list' ? `Any of "${rule.target === 'holdings' ? 'What I own' : lists.find(list => list.id === rule.target)?.name ?? 'a deleted list'}"` : names.get(rule.target) ?? nameOf(rule.target)}: ${inWords(rule.rule).replace(/^./, first => first.toLowerCase())}`);
  const columns = [
    { id: 'on', label: 'On', plain: true, get: rule => rule.on, render: rule => <Toggle on={rule.on} label={`${about(rule)}: on or off`} onChange={on => send(`/alerts/${rule.id}/turn`, { on }).then(() => reload('/alerts'), () => {})} /> },
    { id: 'rule', label: 'Rule', kind: 'text', get: rule => rule.name || about(rule), render: rule => (rule.name ? <span title={about(rule)}>{rule.name}</span> : about(rule)) },
    { id: 'repeat', label: 'Repeat', kind: 'text', get: rule => REPEATS[rule.repeat] }, { id: 'count', label: 'Fired', kind: 'count', get: rule => rule.count ?? 0 },
    { id: 'fired', label: 'Last fired', kind: 'time', get: rule => rule.fired, render: rule => (rule.fired ? formatWhen(rule.fired, now) : '–') },
    { id: 'tools', label: '', plain: true, get: () => null, render: rule => <span className="mb-tools"><button type="button" onClick={() => setEditing(rule)}>Change</button><button type="button" onClick={() => call('DELETE', '/alerts/' + rule.id).then(() => reload('/alerts'), () => {})}>Delete</button></span> },
  ];
  return <section className="ms-box"><div className="mb-tools"><button type="button" onClick={() => setEditing(fresh)}>+ New alert</button></div>
    <Loaded state={state} what="alerts">{({ rules }) => <Table label="Alerts" columns={columns} rows={rules.map(rule => ({ ...rule, key: rule.id }))} empty="No alerts yet. Add one for a price, a list or a scan." />}</Loaded>
    {editing && <AlertForm start={editing} onClose={() => setEditing(null)} />}
  </section>;
}
function History() {
  const { now } = useMarketB(), state = useData('/alerts', { on: 'alert' });
  const columns = [{ id: 't', label: 'Time', kind: 'time', get: row => row.t, render: row => formatWhen(row.t, now) }, { id: 'title', label: 'Alert', kind: 'text', get: row => row.title }, { id: 'detail', label: 'Price then', kind: 'text', get: row => row.detail }];
  return <section className="ms-box"><Loaded state={state} what="the history">{({ log }) => <>
    <Table label="Alert history" columns={columns} rows={log.map(row => ({ ...row, key: row.id }))} empty="Nothing has fired yet." />
    <div className="mb-tools"><ExportButtons name="Alert history" columns={columns.map(column => (column.id === 't' ? { ...column, get: row => new Date(row.t).toISOString() } : column))} rows={log} />{log.length > 0 && <button type="button" onClick={() => call('DELETE', '/alert-log').then(() => reload('/alerts'), () => {})}>Clear the history</button>}</div>
  </>}</Loaded></section>;
}
function Phone({ phone }) {
  const { now } = useMarketB(), [note, setNote] = useState(null), [busy, setBusy] = useState(false);
  const act = (work, done) => { setBusy(true); setNote(null); work.then(() => { reload('/phone'); setNote(done); }, error => setNote(error)).finally(() => setBusy(false)); };
  const change = (body, done = null) => act(call('PUT', '/phone', body), done);
  if (!phone.on) return <><p className="ms-note">Alerts can also reach your Android phone or iPhone through ntfy, a free app that needs no account. The PC has to be on, but no page needs to be open.</p>
    <div className="mb-tools"><button type="button" disabled={busy} onClick={() => change({ on: true })}>Turn on phone alerts</button></div>{note && <Problem error={note} />}</>;
  return <>
    <ol className="mb-steps"><li>Install <strong>ntfy</strong> from the Play Store or App Store.</li><li>In the app press <strong>+</strong> and type this topic name:
      <span className="mb-topic"><code>{phone.topic}</code><button type="button" onClick={() => navigator.clipboard.writeText(phone.topic).then(() => setNote('Copied'), () => setNote('Select the name and copy it by hand'))}>Copy</button></span></li><li>On Android, open the topic's menu and turn on <strong>Instant delivery</strong>. Without it, messages can come late.</li><li>Press Send a test.</li></ol>
    <Facts items={[['Last message', phone.last ? (phone.last.error ?? `Sent ${formatWhen(phone.last.t, now)}`) : 'None yet'], ['Sent today', `${phone.sent} of ${phone.limit}`], ...(phone.waiting ? [['Waiting to go out', String(phone.waiting)]] : [])]} />
    <label className="ms-switch"><input type="checkbox" checked={phone.brief} onChange={event => change({ brief: event.target.checked })} />Only say that an alert fired, without the symbol and price</label>
    <label className="ms-switch"><input type="checkbox" checked={phone.day} onChange={event => change({ day: event.target.checked })} />Send the day in brief after NSE closes, about 15:55 IST. It names no holding of yours</label>
    <div className="mb-tools"><button type="button" disabled={busy} onClick={() => act(send('/phone/test'), 'Sent. It should be on your phone within seconds')}>Send a test</button><button type="button" disabled={busy} onClick={() => change({ fresh: true }, 'Type the new name in the app. The old one gets nothing more')}>New topic name</button><button type="button" disabled={busy} onClick={() => change({ on: false })}>Turn off</button></div>
    {note && (note instanceof Error ? <Problem error={note} /> : <p className="ms-note" role="status">{note}</p>)}
    <p className="ms-note">Messages pass through ntfy.sh, a public service that keeps them for about 12 hours, and up to 14 days in its own backups. Anyone who knows the topic name can read them, so don't share it.</p>
  </>;
}
function Channels() {
  const [state, setState] = useState(popupState), [heard, setHeard] = useState(null), phone = useData('/phone', { on: 'phone' });
  return <><section className="ms-box"><h2>On this PC</h2>
    <dl className="mb-facts"><div><dt>Pop-ups</dt><dd>{{ granted: 'On', denied: 'Blocked in this browser. Allow notifications for 127.0.0.1 in its site settings', default: 'Off', unsupported: 'This browser has none' }[state]}</dd></div><div><dt>Sound</dt><dd>{heard === false ? 'The browser blocked it. Click anywhere on the page, then test again' : 'On for each alert that asks for it'}</dd></div></dl>
    <div className="mb-tools">{state === 'default' && <button type="button" onClick={() => Notification.requestPermission().then(setState)}>Turn on pop-ups</button>}
      <button type="button" onClick={() => { popup({ id: 'test', title: 'Market(Desktop) test', detail: 'Alerts will look like this' }); chime().then(setHeard); }}>Test both</button></div>
    <p className="ms-note">Alerts run as long as the Market(Desktop) program runs. Pop-ups and sound also need one Market(Desktop) page open in the browser. It can be in the background.</p>
    {state === 'unsupported' && <Quiet>Alerts still show inside the page.</Quiet>}
  </section><section className="ms-box"><h2>On your phone</h2><Loaded state={phone} what="the phone settings">{data => <Phone phone={data} />}</Loaded></section></>;
}
const VIEWS = { rules: Rules, history: History, channels: Channels };
export default function Alerts({ sub, item }) { const View = VIEWS[sub]; return <View key={item ?? ''} item={item} />; }
