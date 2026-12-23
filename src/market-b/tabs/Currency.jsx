import React, { useEffect, useMemo, useState } from 'react';
import { dropDoc, freshId, reloadAll, saveDoc, useData, useDoc, useDocs } from '../client.js';
import { useMarketB } from '../context.js';
import { alertAbout, dayBefore, encoded, PERIODS } from '../address.js';
import { dayText, formatDay, formatNumber, formatWhen, NONE } from '../format.js';
import { transferCost } from '../goalMath.js';
import { CURRENCIES } from '../../market-s/data/rates.js';
import { COINS } from '../../market-s/data/crypto.js';
import { TrendLine } from '../../market-s/ui/parts.jsx';
import { istDate } from '../../market-s/refresh/nseClock.js';
import { SymbolHead } from '../panels/Market.jsx';
import { Box } from '../ui/Box.jsx';
import { ExportButtons } from '../ui/ExportButtons.jsx';
import { plainColumns } from '../exportRows.js';
import { Dialog, Facts, Loaded, Quiet } from '../ui/Parts.jsx';
import { PriceChart } from '../ui/PriceChart.jsx';
import { ShareTable } from '../ui/ShareTable.jsx';
import { Table } from '../ui/Table.jsx';
import { TimeLine } from '../ui/TimeLine.jsx';

const FIRST = { pairs: ['USD', 'OMR', 'EUR', 'GBP', 'AED'].map(code => `FX|${code}/INR`), metals: ['METAL|XAU', 'METAL|XAG'], coins: ['COIN|BTC', 'COIN|ETH'] };
const PRICE = [{ rule: 'PRICE', label: 'Rate' }, { rule: 'CHANGE' }, { rule: 'YEAR' }], LTP = [{ rule: 'PRICE', label: 'LTP' }, { rule: 'CHANGE' }], FUTURE = [...LTP, { rule: 'OI' }];
const TREND = [{ id: 'trend', label: 'A month', plain: true, get: () => null, render: row => <span className="mb-trend"><TrendLine points={row.trend} width={90} height={22} label={`${row.symbol}, the last month`} /></span> }];
const IDEAS = [['OMR/INR above 241', 'FX|OMR/INR', 'PRICE > 241'], ['USD/INR moves 0.5% in a day', 'FX|USD/INR', 'abs(CHANGE) > 0.5'], ['Gold falls 2% in a day', 'METAL|XAU', 'CHANGE < -2'], ['Bitcoin moves 5% in a day', 'COIN|BTC', 'abs(CHANGE) > 5']];
const NO_CHART = { size: 'D', studies: [], compare: null };

function Board() {
  const { groups, pick, go } = useMarketB(), [kept, keep] = useDoc('view', 'currency', FIRST), board = useData('/board'), world = useData('/world', { on: 'world' }).data;
  const [adding, setAdding] = useState(null), [settings, saveSettings] = useDoc('view', 'currency-chart', NO_CHART), view = { ...FIRST, ...kept };
  const chosen = /^(FX|METAL|COIN|MCX_FO|GLOBAL)/.test(groups.B) ? groups.B : view.pairs[0], show = row => pick('B', row.key);
  const own = (id, title, columns, choices) => <Box title={title}><ShareTable view={'currency-' + id} name={title} keys={view[id]} columns={columns} onPick={show} picked={chosen} empty="Add one." extra={[...TREND, ...(adding === id ? [{ id: 'gone', label: '', plain: true, get: () => null, render: row => <button type="button" aria-label={`Remove ${row.symbol}`} onClick={event => { event.stopPropagation(); keep({ ...view, [id]: view[id].filter(key => key !== row.key) }); }}>Remove</button> }] : [])]}
    tools={<>{adding === id && <select aria-label={`Add to ${title}`} value="" onChange={event => { if (event.target.value) keep({ ...view, [id]: [...view[id], event.target.value] }); }}><option value="">+ Add</option>{choices.filter(([key]) => !view[id].includes(key)).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>}<button type="button" aria-pressed={adding === id} onClick={() => setAdding(adding === id ? null : id)}>{adding === id ? 'Done' : 'Add or remove'}</button></>} /></Box>;
  const pairs = Object.entries(CURRENCIES).flatMap(([code, name]) => ['INR', 'OMR'].filter(to => to !== code && !(code === 'INR' && to === 'OMR')).map(to => [`FX|${code}/${to}`, `${code}/${to}, ${name}`]));
  return <>
    <div className="mb-thirds">
      {own('pairs', 'Currency', PRICE, pairs)}
      <Loaded state={board} what="the lists">{({ mcx }) => <Box title="MCX futures, nearest month">{mcx.length ? <ShareTable view="currency-mcx" name="MCX futures" keys={mcx} columns={FUTURE} onPick={show} picked={chosen} /> : <Quiet>MCX contracts arrive with the symbol lists at 08:30.</Quiet>}</Box>}</Loaded>
      <Box title="World">{board.data?.world.length ? <ShareTable view="currency-world" name="World" keys={board.data.world} columns={LTP} onPick={show} picked={chosen} /> : <Quiet>World symbols arrive with the symbol lists at 08:30.</Quiet>}</Box>
    </div>
    <div className="mb-beside">
      <Box><SymbolHead symbol={chosen} /><PriceChart symbol={chosen} settings={settings} onSettings={saveSettings} tall /></Box>
      <div className="ms-stack">{own('metals', 'Metals, world price in rupees', [{ rule: 'PRICE' }, { rule: 'CHANGE' }, { rule: 'YEAR' }], [['METAL|XAU', 'Gold'], ['METAL|XAG', 'Silver'], ['METAL|XPT', 'Platinum'], ['METAL|HG', 'Copper']])}{own('coins', 'Coins, in US dollars', LTP, Object.entries(COINS).map(([code, name]) => ['COIN|' + code, name]))}
        <Box title="Economy"><Facts items={[['RBI rate', world?.policy?.IN ? formatNumber(world.policy.IN.percent, 2) + '%' : null], ['US rate', world?.policy?.US ? formatNumber(world.policy.US.percent, 2) + '%' : null]]} /></Box>
        <Box title="Alert ideas"><div className="mb-tools">{IDEAS.map(([name, target, rule]) => <button key={name} type="button" onClick={() => go(alertAbout({ scope: 'symbol', target, rule, repeat: 'daily', name }))}>{name}</button>)}</div></Box></div>
    </div>
    <p className="ms-source">Currency: Frankfurter, once a day. Metals: gold-api, without duty or GST. Coins: Binance. Futures and world symbols: Upstox, with your token.</p>
  </>;
}

const CODES = Object.entries(CURRENCIES).map(([code, name]) => [code, `${code}, ${name}`]);
const pairOf = (from, to) => `FX|${from}/${to}`;
/** The newest rate on or before a day. */
function rateOn(rows, day) {
  let found = null;
  for (const row of rows ?? []) { if (row.day > day) break; found = row; }
  return found;
}
const START = { amount: 100, from: 'OMR', to: 'INR', years: 1 };
function Converter() {
  const { now } = useMarketB(), today = istDate(now), [kept, keep] = useDoc('view', 'converter', START), [day, setDay] = useState(''), view = { ...START, ...kept };
  const state = useData(view.from === view.to ? null : '/bars?key=' + encoded(pairOf(view.from, view.to)), { on: 'world job' }), rows = state.data?.rows, wanted = Number((day || today).replaceAll('-', '')), rate = rateOn(rows, wanted);
  const lines = useMemo(() => { const from = dayBefore(view.years, now); return [{ id: 'rate', name: `${view.from}/${view.to}`, colour: 1, points: (rows ?? []).filter(row => row.day >= from).map(row => ({ time: dayText(row.day), value: row.c })) }]; }, [rows, view.years, view.from, view.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const select = (id, label) => <label>{label} <select value={view[id]} onChange={event => keep({ ...view, [id]: event.target.value })}>{CODES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>;
  const digits = rate && rate.c < 10 ? 4 : 2;
  return <><div className="mb-halves">
    <Box title="Convert"><div className="mb-form">
      <label>Amount <input type="number" min="0" step="any" value={view.amount} onChange={event => keep({ ...view, amount: event.target.value === '' ? '' : Number(event.target.value) })} /></label>{select('from', 'From')}{select('to', 'To')}
      <label>On <input type="date" min="1999-01-04" max={today} value={day || today} onChange={event => setDay(event.target.value)} /></label><button type="button" onClick={() => keep({ ...view, from: view.to, to: view.from })}>Swap</button></div>
      {view.from === view.to ? <Quiet>Choose two currencies.</Quiet> : <Loaded state={state} what="rates">{() => (rate ? <><p className="ms-big">{formatNumber(Number(view.amount) * rate.c, view.to === 'OMR' ? 3 : 2)} {view.to}</p><p className="ms-source">1 {view.from} = {formatNumber(rate.c, digits)} {view.to}, {formatDay(dayText(rate.day))}. A market rate, not a bank&apos;s.</p></> : <Quiet>{rows?.length ? `Rates start on ${formatDay(dayText(rows[0].day))}.` : 'Rates since 1999 arrive at 03:30. To get them now, open Data > Jobs.'}</Quiet>)}</Loaded>}</Box>
    <Box title={`${view.from}/${view.to}`}><div className="mb-tools"><div className="ms-choice" role="group" aria-label="Period">{PERIODS.map(([value, text]) => <button key={text} type="button" aria-pressed={view.years === value} onClick={() => keep({ ...view, years: value })}>{text}</button>)}</div></div>{lines[0].points.length > 1 ? <TimeLine tall lines={lines} digits={digits} label={`${view.from}/${view.to}`} /> : <Quiet>No rates to draw yet.</Quiet>}</Box>
  </div><Transfers today={today} /></>;
}
const NEW_TRANSFER = { from: 'OMR', to: 'INR', sent: '', fee: 0, received: '', bank: '' };
function Transfers({ today }) {
  const transfers = useDocs('transfer'), [form, setForm] = useState(null), set = patch => setForm({ ...form, ...patch });
  // Each row fetches the history of its own pair through a small component without a view.
  const [rates, setRates] = useState({});
  const cost = row => transferCost(row, rates[row.id]);
  const keep = event => { event.preventDefault(); const { id, savedAt: _, ...rest } = form; saveDoc('transfer', id ?? freshId('transfer'), { ...rest, sent: Number(form.sent), fee: Number(form.fee), received: Number(form.received) }).then(() => { reloadAll('/docs/transfer'); setForm(null); }, () => {}); };
  const columns = [
    { id: 'day', label: 'Day', kind: 'text', get: row => row.day, render: row => formatDay(row.day) }, { id: 'bank', label: 'Through', kind: 'text', get: row => row.bank }, { id: 'sent', label: 'Sent', kind: 'text', get: row => row.sent, render: row => `${formatNumber(row.sent, 2)} ${row.from}` }, { id: 'fee', label: 'Fee', kind: 'number', get: row => row.fee },
    { id: 'received', label: 'Received', kind: 'text', get: row => row.received, render: row => `${formatNumber(row.received, 2)} ${row.to}` }, { id: 'rate', label: 'Rate you got', kind: 'number', get: row => row.received / row.sent, digits: 4 }, { id: 'market', label: 'Market rate', kind: 'number', digits: 4, get: row => rates[row.id] ?? null },
    { id: 'lost', label: 'Cost in all', kind: 'number', get: row => cost(row)?.lost ?? null, render: row => (cost(row) ? `${formatNumber(cost(row).lost, 0)} ${row.to}` : NONE) }, { id: 'share', label: 'Cost, %', kind: 'percent', digits: 2, get: row => (cost(row) ? cost(row).share * 100 : null) },
    { id: 'tools', label: '', plain: true, get: () => null, render: row => <span className="mb-tools"><button type="button" onClick={() => setForm(transfers.find(item => item.id === row.id))}>Change</button><button type="button" onClick={() => dropDoc('transfer', row.id).then(() => reloadAll('/docs/transfer'), () => {})}>Delete</button></span> },
  ];
  return <Box title="My transfers"><p className="ms-note">Enter what you sent and what arrived, and see what the bank kept against the day&apos;s market rate.</p>
    <div className="mb-tools"><button type="button" onClick={() => setForm({ ...NEW_TRANSFER, day: today })}>+ Add a transfer</button><ExportButtons name="transfers" columns={columns} rows={transfers} /></div>
    {transfers.map(row => <DayRate key={row.id + row.day + row.from + row.to} row={row} onRate={value => setRates(held => (held[row.id] === value ? held : { ...held, [row.id]: value }))} />)}
    <Table label="Transfers" columns={columns} rows={transfers.map(row => ({ ...row, key: row.id }))} sort={{ id: 'day', down: true }} empty="No transfers yet." />
    {form && <Dialog title="Transfer" onClose={() => setForm(null)}><form className="mb-form" onSubmit={keep}>
      <label>Day <input type="date" max={today} value={form.day} onChange={event => set({ day: event.target.value })} /></label><label>Through <input type="text" value={form.bank} maxLength={60} placeholder="Bank or exchange house" onChange={event => set({ bank: event.target.value })} /></label>
      {[['from', 'Sent in'], ['to', 'Received in']].map(([id, label]) => <label key={id}>{label} <select value={form[id]} onChange={event => set({ [id]: event.target.value })}>{CODES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>)}
      {[['sent', 'Amount sent'], ['fee', 'Fee on top'], ['received', 'Amount received']].map(([id, label]) => <label key={id}>{label} <input type="number" min="0" step="any" value={form[id]} onChange={event => set({ [id]: event.target.value })} /></label>)}
      <button type="submit" disabled={!form.day || form.from === form.to || !(Number(form.sent) > 0) || !(Number(form.received) > 0) || !(Number(form.fee) >= 0)}>Keep it</button></form></Dialog>}
  </Box>;
}
function DayRate({ row, onRate }) {
  const rows = useData('/bars?key=' + encoded(pairOf(row.from, row.to))).data?.rows, value = rateOn(rows, Number(row.day.replaceAll('-', '')))?.c;
  useEffect(() => { if (value) onRate(value); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function Economy() {
  const { now, go } = useMarketB(), world = useData('/world', { on: 'world' }), releases = useData('/news?topic=Official&limit=60', { on: 'world' });
  return <div className="mb-halves">
    <div className="ms-stack"><Box title="India and the US"><Loaded state={world} what="figures">{({ policy, inflation, growth }) => { const figures = [['RBI policy rate', policy?.IN?.percent, policy?.IN && formatDay(policy.IN.date), 'BIS'], ['US policy rate', policy?.US?.percent, policy?.US && formatDay(policy.US.date), 'BIS'], ['Rate gap, India over US', policy?.IN && policy?.US ? policy.IN.percent - policy.US.percent : null, '', ''], ['India inflation, a year', inflation?.percent, inflation?.year, 'World Bank'], ['India GDP growth, a year', growth?.percent, growth?.year, 'World Bank']]; return <><table className="mb-table"><thead><tr><th>Figure</th><th>Now</th><th data-kind="text">As of</th><th data-kind="text">Source</th></tr></thead><tbody>
      {figures.map(([name, value, when, source]) => <tr key={name}><th scope="row">{name}</th><td>{value === null || value === undefined ? NONE : formatNumber(value, 2) + '%'}</td><td data-kind="text">{when ?? ''}</td><td data-kind="text">{source}</td></tr>)}
    </tbody></table><div className="mb-tools"><ExportButtons name="economy" columns={plainColumns(['Figure', 'Now, %', 'As of', 'Source'])} rows={figures} /></div></>; }}</Loaded></Box>
    <Box title="Coming releases"><p className="ms-note">No free source gives a calendar of releases that this program may keep. Quick Market info shows one from TradingView under News &gt; Calendar.</p><div className="mb-tools"><a className="ms-button" href="#/market-s?tab=news&sub=calendar">Open it in Quick Market info</a></div></Box></div>
    <Box title="Official releases"><div className="mb-tools">{['consumer price', 'gross domestic product', 'policy'].map(words => <button key={words} type="button" onClick={() => go(alertAbout({ scope: 'news', target: words, repeat: 'every', official: true, name: `Release: ${words}` }))}>Alert on &quot;{words}&quot;</button>)}</div>
      <Loaded state={releases} what="releases">{rows => (rows.length ? <ul className="mb-stories">{rows.map(row => <li key={row.id}><a href={row.url} target="_blank" rel="noreferrer noopener">{row.title}</a><small>{formatWhen(row.t, now)} {row.source}</small></li>)}</ul> : <Quiet>No releases in the last 90 days.</Quiet>)}</Loaded></Box>
  </div>;
}
const VIEWS = { board: Board, converter: Converter, economy: Economy };
export default function Currency({ sub }) { const View = VIEWS[sub] ?? Board; return <View />; }
