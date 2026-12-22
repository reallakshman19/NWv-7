import React, { useMemo, useState } from 'react';
import { dropDoc, freshId, reloadAll, saveDoc, useData, useDoc, useDocs } from '../client.js';
import { useMarketB } from '../context.js';
import { dayText, formatClock, formatDay, formatNumber, formatPrice } from '../format.js';
import { DayFigures, Levels, News, OrderBook, SymbolHead } from '../panels/Market.jsx';
import { chainColumns, chainFacts, chainRows, LEG_CHOICES } from '../panels/chain.js';
import { ChainTable, FuturesTable, PriceList, ScanTable } from '../panels/Trading.jsx';
import { read } from '../rules.js';
import { ExportButtons } from '../ui/ExportButtons.jsx';
import { Dialog, Facts, Loaded, Problem, Quiet } from '../ui/Parts.jsx';
import { PriceChart } from '../ui/PriceChart.jsx';
import { RuleEditor } from '../ui/RuleEditor.jsx';
import { TimeLine } from '../ui/TimeLine.jsx';
import { ColumnEditor } from '../ui/ViewEditor.jsx';

const Box = ({ title, children, className = '' }) => <section className={'ms-box ' + className} aria-label={title}>{title && <h2>{title}</h2>}{children}</section>;
const NO_CHART = {};

function ListPicker({ value, onChange }) {
  const lists = useDocs('list'), [asking, setAsking] = useState(null);
  const current = lists.find(list => list.id === value) ?? lists[0];
  const finish = event => {
    event.preventDefault();
    const name = asking.name.trim(); if (!name) return;
    const id = asking.id ?? freshId('list');
    saveDoc('list', id, { name, keys: asking.id ? current.keys : [] }).then(() => { reloadAll('/docs/list'); setAsking(null); onChange(id); }, () => {});
  };
  return <span className="mb-tools">
    <label>List <select value={current?.id ?? ''} onChange={event => onChange(event.target.value)}>{lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}</select></label>
    <button type="button" onClick={() => setAsking({ id: null, name: '' })}>New list</button>
    {current && <button type="button" onClick={() => setAsking({ id: current.id, name: current.name })}>Rename</button>}
    {lists.length > 1 && <button type="button" onClick={() => dropDoc('list', current.id).then(() => { reloadAll('/docs/list'); onChange(null); }, () => {})}>Delete</button>}
    {asking && <Dialog title={asking.id ? 'Rename the list' : 'New list'} onClose={() => setAsking(null)}><form className="mb-form" onSubmit={finish}><label>Name <input type="text" autoFocus value={asking.name} maxLength={60} onChange={event => setAsking({ ...asking, name: event.target.value })} /></label><button type="submit" disabled={!asking.name.trim()}>Keep it</button></form></Dialog>}
  </span>;
}

/** The chart that follows linked group A. Live and Futures share its settings. */
function LinkedChart() {
  const { groups } = useMarketB(), [settings, keep] = useDoc('view', 'day-chart', NO_CHART);
  return <><SymbolHead symbol={groups.A} /><PriceChart tall symbol={groups.A} settings={settings} onSettings={keep} /></>;
}
function Live() {
  const { groups, pick } = useMarketB(), symbol = groups.A;
  const [view, keep] = useDoc('view', 'day-live', { list: null });
  return <>
    <div className="mb-tools mb-bar"><ListPicker value={view.list} onChange={list => keep({ list })} /><span className="ms-source">Linked group A</span></div>
    <div className="mb-live">
      <Box className="mb-area-list"><PriceList view="day-live-list" listId={view.list} onPick={key => pick('A', key)} picked={symbol} /></Box>
      <Box className="mb-area-chart"><LinkedChart /></Box>
      <Box title="Order book" className="mb-area-book"><OrderBook symbol={symbol} /></Box>
      <Box title="Day figures"><DayFigures symbol={symbol} /></Box>
      <Box title="Levels"><Levels symbol={symbol} /></Box>
      <Box title="News on this one"><News symbol={symbol} /></Box>
    </div>
  </>;
}

const NIFTY = 'NSE_INDEX|Nifty 50', SOFT = { columns: ['oi', 'oiChange', 'iv', 'delta', 'ltp'], around: 10 };
/** Open interest by strike: calls to the right of the line, puts to the left would mislead, so each strike has two bars. */
function InterestBars({ chain, around }) {
  const middle = chain.strikes.findIndex(row => row.strike === chain.figures.atm);
  const rows = around ? chain.strikes.slice(Math.max(0, middle - around), middle + around + 1) : chain.strikes;
  const most = Math.max(1, ...rows.flatMap(row => [row.call.oi ?? 0, row.put.oi ?? 0]));
  return <figure className="mb-interest"><figcaption><span><i data-colour="2" />Calls</span><span><i data-colour="1" />Puts</span></figcaption>
    <div role="img" aria-label="Open interest by strike. The table beside it has the same numbers.">{rows.map(row => <div key={row.strike} data-atm={row.strike === chain.figures.atm || undefined} title={`${row.strike}: calls ${formatNumber(row.call.oi, 0)}, puts ${formatNumber(row.put.oi, 0)}`}>
      <span>{formatNumber(row.strike, row.strike % 1 ? 1 : 0)}</span><b><i data-colour="2" style={{ width: (row.call.oi ?? 0) / most * 100 + '%' }} /><i data-colour="1" style={{ width: (row.put.oi ?? 0) / most * 100 + '%' }} /></b></div>)}</div></figure>;
}
function Options() {
  const { session, groups } = useMarketB(), list = useData('/options');
  const [view, keep] = useDoc('view', 'day-options', SOFT);
  const [chosen, setChosen] = useState({ key: null, expiry: null, at: null });
  const [compare, setCompare] = useState(false);
  const unders = list.data?.unders ?? [];
  const key = chosen.key ?? (unders.some(row => row.key === groups.A) ? groups.A : NIFTY);
  const expiries = useData('/options/expiries?key=' + encodeURIComponent(key)).data ?? [];
  const expiry = chosen.expiry && expiries.includes(chosen.expiry) ? chosen.expiry : expiries[0];
  const base = expiry ? `key=${encodeURIComponent(key)}&expiry=${expiry}` : null;
  const state = useData(base && `/options/chain?${base}${chosen.at ? '&at=' + chosen.at : ''}`, { every: chosen.at || session?.phase === 'closed' ? 0 : 5_000 });
  const day = useData(base && '/options/day?' + base, { every: 60_000 });
  const before = useData(compare && base && day.data ? `/options/day?${base}&date=${day.data.before}` : null);
  const lines = useMemo(() => {
    const shift = row => ({ time: Math.floor(row.t / 1000) + 19_800, value: row.pcr });
    const made = [{ id: 'today', name: 'Today', points: (day.data?.rows ?? []).filter(row => row.pcr !== null).map(shift) }];
    // Yesterday is moved onto today's hours, so the two can be compared.
    if (compare && before.data?.rows.length && day.data?.date) { const gap = (Date.parse(day.data.date) - Date.parse(before.data.date)) / 1000; made.push({ id: 'before', name: formatDay(before.data.date), points: before.data.rows.filter(row => row.pcr !== null).map(row => ({ ...shift(row), time: shift(row).time + gap })) }); }
    return made;
  }, [day.data, before.data, compare]);
  const set = patch => keep({ columns: view.columns, around: view.around, ...patch });
  return <>
    <div className="mb-tools mb-bar">
      <label>Options on <select value={key} onChange={event => setChosen({ key: event.target.value, expiry: null, at: null })}>{unders.length ? unders.map(row => <option key={row.key} value={row.key}>{row.name}</option>) : <option value={key}>NIFTY</option>}</select></label>
      <label>Expiry <select value={expiry ?? ''} onChange={event => setChosen({ ...chosen, expiry: Number(event.target.value), at: null })}>{expiries.map(date => <option key={date} value={date}>{formatDay(dayText(date))}</option>)}</select></label>
      <label>Strikes <select value={view.around} onChange={event => set({ around: Number(event.target.value) })}>{[[5, '5 each side'], [10, '10 each side'], [20, '20 each side'], [0, 'All']].map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
      <label>Time <select value={chosen.at ?? ''} onChange={event => setChosen({ ...chosen, at: Number(event.target.value) || null })}><option value="">Now</option>{[...(day.data?.times ?? [])].reverse().map(at => <option key={at} value={at}>{formatClock(at)}</option>)}</select></label>
      <details className="mb-menu"><summary>Columns</summary><fieldset className="mb-pick"><legend>Shown for calls and puts</legend>{LEG_CHOICES.map(([id, label]) => <label key={id}><input type="checkbox" checked={view.columns.includes(id)} onChange={event => { const next = LEG_CHOICES.map(([name]) => name).filter(name => (name === id ? event.target.checked : view.columns.includes(name))); if (next.length) set({ columns: next }); }} />{label}</label>)}</fieldset></details>
    </div>
    <Loaded state={state} what="the option chain">{chain => <>
      <Box><Facts items={[['Spot', formatPrice(chain.spot)], ...chainFacts(chain.figures), ['Lot', chain.lot]]} />{(chain.stale || state.error) && <Problem error={{ message: chain.stale || state.error.message }}>Showing the last answer.</Problem>}</Box>
      <Box title={`Chain at ${formatClock(chain.at)}`}><ChainTable chain={chain} around={view.around} columns={view.columns} />
        <div className="mb-tools"><ExportButtons name={`options-${unders.find(row => row.key === key)?.name ?? ''}-${expiry}`} columns={chainColumns(view.columns)} rows={chainRows(chain)} /></div></Box>
      <div className="mb-halves">
        <Box title="Open interest by strike"><InterestBars chain={chain} around={view.around || 20} /></Box>
        <Box title="Put-call ratio through the day">{lines[0].points.length > 1 ? <TimeLine lines={lines} intraday label="Put-call ratio through the day" /> : <Quiet>{day.error ? day.error.message : 'The line starts once a few readings are kept.'}</Quiet>}
          <div className="mb-tools"><button type="button" aria-pressed={compare} disabled={!day.data} onClick={() => setCompare(!compare)}>{compare ? 'Only today' : 'Compare with the day before'}</button></div></Box>
      </div>
    </>}</Loaded>
  </>;
}

const GROUP_NAMES = { all: 'All NSE shares', main: 'NSE main board', top500: '500 most traded today', futures: 'Shares with futures' };
const strip = ({ name, rule, universe, columns, sort, down }) => ({ name, rule, universe, columns, sort, down });
function Scanners() {
  const { groups, pick, go, notify } = useMarketB();
  const { data, error } = useData('/scans', { on: 'scans doc' }), lists = useDocs('list');
  const [chosen, setChosen] = useState(null), [draft, setDraft] = useState(null), [columns, setColumns] = useState(false), [target, setTarget] = useState('');
  if (!data) return error ? <Problem error={error} /> : <Quiet>Getting scans</Quiet>;
  const current = data.scans.find(scan => scan.id === chosen) ?? data.scans[0];
  const scan = draft?.id === current.id ? draft : current;
  const problem = read(scan.rule).error;
  // The table keeps the last rule that works while you are typing.
  const working = problem ? current : scan;
  const changed = draft?.id === current.id && JSON.stringify(strip(draft)) !== JSON.stringify(strip(current));
  const edit = patch => setDraft({ ...scan, ...patch });
  const keep = (asNew) => {
    const id = asNew || current.ready ? freshId('scan') : current.id;
    const name = asNew || current.ready ? `${scan.name}, mine` : scan.name;
    return saveDoc('scan', id, { ...strip(scan), name }).then(() => { reloadAll('/scans'); setDraft(null); setChosen(id); }, () => {});
  };
  const count = id => data.counts.find(row => row.id === id);
  return <div className="mb-scans">
    <Box title="My scans">
      <ul className="mb-list">{data.scans.map(item => <li key={item.id}><button type="button" aria-current={item.id === current.id || undefined} onClick={() => { setChosen(item.id); setDraft(null); }}><span className="ms-clip">{item.name}</span><small>{count(item.id)?.error ? 'error' : count(item.id)?.found ?? '–'}</small></button></li>)}</ul>
      <div className="mb-tools"><button type="button" onClick={() => { const id = freshId('scan'); saveDoc('scan', id, { name: 'New scan', rule: 'CHANGE > 2', universe: 'all', columns: ['PRICE', 'CHANGE', 'VOLUME_X', 'RSI'], sort: 'CHANGE', down: true }).then(() => { reloadAll('/scans'); setChosen(id); setDraft(null); }, () => {}); }}>+ New scan</button></div>
      <p className="ms-note">Scans run every minute with your Upstox token, and about every three minutes without it.</p>
    </Box>
    <div className="ms-stack">
      <Box title={scan.name}>
        {!current.ready && <label className="mb-inline">Name <input type="text" value={scan.name} maxLength={60} onChange={event => edit({ name: event.target.value })} /></label>}
        <RuleEditor key={current.id} label="Scan rule" value={scan.rule} onChange={rule => edit({ rule })} />
        <div className="mb-tools">
          <label>In <select value={scan.universe} onChange={event => edit({ universe: event.target.value })}>{Object.entries(GROUP_NAMES).map(([id, text]) => <option key={id} value={id}>{text}</option>)}{lists.map(list => <option key={list.id} value={'list:' + list.id}>List: {list.name}</option>)}</select></label>
          <button type="button" disabled={Boolean(problem) || (!changed && !current.ready)} onClick={() => keep(false)}>{current.ready ? 'Keep my own copy' : 'Keep changes'}</button>
          {!current.ready && <button type="button" onClick={() => keep(true)}>Copy</button>}
          {!current.ready && <button type="button" onClick={() => dropDoc('scan', current.id).then(() => { reloadAll('/scans'); setChosen(null); setDraft(null); }, () => {})}>Delete</button>}
          <button type="button" disabled={changed} title={changed ? 'Keep your changes first' : undefined} onClick={() => go({ tab: 'alerts', sub: 'rules', item: 'scan:' + current.id })}>Alert me on new hits</button>
        </div>
      </Box>
      <Box title="Results"><ScanTable key={working.id} scan={working} onPick={key => pick('A', key)} picked={groups.A} tools={result => <>
        <button type="button" onClick={() => setColumns(true)}>Columns</button>
        <select aria-label="Send the results to a list" value={target} onChange={event => { const list = lists.find(item => item.id === event.target.value); setTarget(''); if (list) saveDoc('list', list.id, { name: list.name, keys: [...new Set([...list.keys, ...result.rows.map(row => row.key)])].slice(0, 500) }).then(() => notify(`Added to ${list.name}`), () => {}); }}><option value="">Send to a list</option>{lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}</select>
      </>} /></Box>
    </div>
    {columns && <ColumnEditor columns={scan.columns.map(rule => ({ rule }))} onChange={next => edit({ columns: next.map(column => column.rule) })} onClose={() => setColumns(false)} />}
  </div>;
}

function Futures() {
  const { groups, pick } = useMarketB();
  const [chosen, setChosen] = useState({ segment: 'NSE_FO', expiry: 0 });
  const state = useData(`/futures?segment=${chosen.segment}&expiry=${chosen.expiry}`, { on: 'board', every: 60_000 });
  return <>
    <div className="mb-tools mb-bar">
      <label>Market <select value={chosen.segment} onChange={event => setChosen({ segment: event.target.value, expiry: 0 })}><option value="NSE_FO">NSE index and stock futures</option><option value="MCX_FO">MCX commodities, nearest month</option></select></label>
      {state.data && <label>Expiry <select value={chosen.expiry} onChange={event => setChosen({ ...chosen, expiry: Number(event.target.value) })}><option value={0}>{chosen.segment === 'MCX_FO' ? 'Nearest of each' : 'Nearest'}</option>{state.data.expiries.map(date => <option key={date} value={date}>{formatDay(dayText(date))}</option>)}</select></label>}
    </div>
    <div className="mb-beside"><Box><Loaded state={state} what="futures">{({ rows }) => <FuturesTable rows={rows} onPick={key => pick('A', key)} picked={groups.A} />}</Loaded>
      <p className="ms-note">Reading puts price and open interest together. New buying: both up. New selling: price down, open interest up. Sellers leaving: price up, open interest down. Buyers leaving: both down.</p></Box>
    <Box className="mb-stay"><LinkedChart /></Box></div>
  </>;
}
const VIEWS = { live: Live, options: Options, scanners: Scanners, futures: Futures };
export default function Day({ sub }) { const View = VIEWS[sub]; return <View />; }
