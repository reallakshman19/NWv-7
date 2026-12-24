import React, { useState } from 'react';
import { fundStore, useFundStore } from '../../market/features/funds/fundStore.js';
import { INDEX_FUND, isFundCode, shortFundName } from '../data/funds.js';
import { RANGES, compareFunds, sipValue, sliceRange, toPoints, worstFall } from '../data/fundViews.js';
import { plenitude } from '../data/widgets.js';
import { useMarketItems } from '../refresh/marketSEngine.js';
import { nextNavUpdate } from '../refresh/nseClock.js';
import { useMarketS } from '../ui/context.js';
import { formatClock, formatDay, formatNumber } from '../ui/format.js';
import { FundSearch } from '../ui/FundSearch.jsx';
import { LineChart } from '../ui/LineChart.jsx';
import { SharedFunds } from '../ui/SharedLists.jsx';
import { Change, Choice, SourceLine, TrendLine, Waiting } from '../ui/parts.jsx';
import { useWide } from '../ui/useWide.js';
import { WidgetBox } from '../ui/WidgetBox.jsx';

const rangeOptions = RANGES.map(([id]) => [id, id === 'ALL' ? 'All' : id]);
const nav = value => formatNumber(value, 2);
const MAX_COMPARE = 4;

/** Chart and returns of one fund, beside a NIFTY 50 index fund. */
function FundCard({ code }) {
  const { now, theme, go } = useMarketS();
  const { savedCodes } = useFundStore().state;
  const [range, setRange] = useState('1Y');
  const [message, setMessage] = useState('');
  const read = useMarketItems([`fundfull:${code}`, `fund:${code}`, `fund:${INDEX_FUND.code}`]);
  const full = read(`fundfull:${code}`), brief = read(`fund:${code}`), index = read(`fund:${INDEX_FUND.code}`).value;
  const fund = brief.value, history = full.value?.history;
  const saved = savedCodes.includes(code);
  if (!fund) {
    if (brief.failures < 2) return <section className="ms-box"><Waiting state={brief} what="This fund" /></section>;
    return <WidgetBox title={`Fund ${code}`} sources={[plenitude('fund', { code }, theme, 680, 580)]} note="The NAV service did not answer, so this is the provider's own card." />;
  }
  const fall = history && worstFall(history);
  const toggle = () => {
    const result = saved ? fundStore.removeFund(code) : fundStore.saveFund(code);
    setMessage(result.ok ? '' : result.error);
  };
  return <section className="ms-box ms-fund">
    <h2>{shortFundName(fund.name)}</h2>
    <p><strong className="ms-big">{nav(fund.nav)}</strong> <Change value={fund.day} digits={2} /> <small>NAV {formatDay(fund.date, now)}{fund.category && `, ${fund.category}`}</small></p>
    <div className="ms-fundbody"><div className="ms-stack"><Choice label="Period" value={range} onChange={setRange} options={rangeOptions} />
    {history ? <LineChart key={range} label={`NAV of ${fund.name}`} format={nav} series={[{ id: code, name: 'NAV', points: toPoints(sliceRange(history, range)) }]} />
      : <Waiting state={full} what="Full history" />}</div>
    <div className="ms-stack"><table className="ms-table"><thead><tr><th>Returns</th><th className="ms-num">This fund</th><th className="ms-num">NIFTY 50 fund</th></tr></thead><tbody>
      {[['1 month', 'month'], ['1 year', 'year'], ['3 years, a year', 'year3']].map(([name, key]) => <tr key={key}>
        <td>{name}</td><td className="ms-num"><Change value={fund[key]} /></td><td className="ms-num"><Change value={index?.[key]} /></td></tr>)}
    </tbody></table>
    {fall && <p className="ms-note">Worst fall {formatNumber(Math.abs(fall.fall) * 100, 1)}%, {formatDay(fall.from, now)} to {formatDay(fall.to, now)}. NIFTY 50 fund: {INDEX_FUND.name}, direct.</p>}</div></div>
    <div className="ms-line">
      <button type="button" onClick={toggle}>{saved ? 'Remove from my funds' : 'Add to my funds'}</button>
      <button type="button" onClick={() => go({ tab: 'funds', sub: 'compare', key: [code, INDEX_FUND.code].filter((item, at, all) => all.indexOf(item) === at).join(',') })}>Compare</button>
      {message && <p role="alert" className="ms-warn">{message}</p>}
    </div>
  </section>;
}

const SORTS = { year: '1 year', year3: '3 years', month: '1 month', day: '1 day', name: 'Name' };

function MyFunds({ itemKey }) {
  const { now, go } = useMarketS();
  const wide = useWide();
  const { savedCodes } = useFundStore().state;
  const [sort, setSort] = useState('year');
  const [open, setOpen] = useState(itemKey);
  const read = useMarketItems(savedCodes.map(code => 'fund:' + code));
  const rows = savedCodes.map(code => ({ code, state: read('fund:' + code), fund: read('fund:' + code).value }));
  rows.sort((a, b) => (sort === 'name' ? (a.fund?.name ?? '').localeCompare(b.fund?.name ?? '') : (b.fund?.[sort] ?? -9) - (a.fund?.[sort] ?? -9)));
  const selected = savedCodes.includes(open) ? open : wide ? rows[0]?.code : null;
  if (!savedCodes.length) return <div className="ms-stack"><p className="ms-quiet">No funds added yet. <button type="button" onClick={() => go({ tab: 'funds', sub: 'find' })}>Find a fund</button></p><SharedFunds /></div>;
  const pick = code => setOpen(code === selected && !wide ? 'none' : code);
  const name = ({ code, fund, state }) => (fund ? shortFundName(fund.name) : state.failures ? `Fund ${code}, no answer yet` : `Fund ${code}, loading`);
  return <div className="ms-stack">
    <div className="ms-line"><label>Sort by <select value={sort} onChange={event => setSort(event.target.value)}>{Object.entries(SORTS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
      <small>Next NAV update {formatClock(nextNavUpdate(now))} IST</small></div>
    {wide ? <section className="ms-box"><table className="ms-table ms-pickable"><thead><tr><th>Fund</th><th className="ms-num">NAV</th><th className="ms-num">Date</th>
      <th className="ms-num">1 day</th><th className="ms-num">1 month</th><th className="ms-num">1 year</th><th className="ms-num">3 years, a year</th><th>30 days</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.code} aria-selected={row.code === selected}>
      <td><button type="button" onClick={() => pick(row.code)}>{name(row)}</button></td><td className="ms-num"><strong>{nav(row.fund?.nav)}</strong></td><td className="ms-num">{row.fund ? formatDay(row.fund.date, now) : ''}</td>
      {['day', 'month', 'year', 'year3'].map(key => <td key={key} className="ms-num"><Change value={row.fund?.[key]} /></td>)}
      <td className="ms-trend-cell"><TrendLine points={row.fund?.trend} label="Last 30 days" height={24} /></td></tr>)}</tbody></table></section>
      : <section className="ms-box"><ul className="ms-rows ms-fundrows">{rows.map(row => <li key={row.code}>
        <button type="button" aria-expanded={row.code === selected} onClick={() => pick(row.code)}>
          <span>{name(row)}</span><strong className="ms-num">{nav(row.fund?.nav)}</strong>
          <small>{row.fund && <>{formatDay(row.fund.date, now)} <Change value={row.fund.day} /> 1 year <Change value={row.fund.year} /></>}</small><TrendLine points={row.fund?.trend} label="Last 30 days" height={20} />
        </button>{row.code === selected && <FundCard code={row.code} />}</li>)}</ul></section>}
    {wide && selected && <FundCard key={selected} code={selected} />}
    <SourceLine states={rows.map(row => row.state)} />
    <SharedFunds />
  </div>;
}

function Find({ itemKey }) {
  const { go } = useMarketS();
  const wide = useWide();
  const selected = isFundCode(itemKey) ? itemKey : null;
  const pick = code => go({ tab: 'funds', sub: 'find', key: code === selected && !wide ? null : code }, { replace: true });
  return <FundSearch onPick={pick} selected={selected} wide={wide} card={selected && <FundCard key={selected} code={selected} />} />;
}

function Compare({ itemKey }) {
  const { now, go } = useMarketS();
  const { savedCodes } = useFundStore().state;
  const [range, setRange] = useState('3Y');
  const [adding, setAdding] = useState(false);
  const asked = (itemKey ?? '').split(',').filter(isFundCode);
  const codes = [...new Set(asked.length ? asked : [...savedCodes.slice(0, 3), INDEX_FUND.code])].slice(0, MAX_COMPARE);
  const read = useMarketItems(codes.map(code => 'fundfull:' + code));
  const funds = codes.map(code => read('fundfull:' + code).value).filter(Boolean);
  const late = codes.filter(code => !read('fundfull:' + code).value);
  const result = funds.length > 1 && !late.length ? compareFunds(funds, range) : null;
  const set = next => { setAdding(false); go({ tab: 'funds', sub: 'compare', key: next.join(',') }, { replace: true }); };
  const letter = index => 'ABCD'[index];
  const sip = funds.map(fund => sipValue(fund.history, 10_000, 3));
  return <div className="ms-stack">
    <div className="ms-line">{codes.map((code, index) => <span key={code} className="ms-chip"><i style={{ background: `var(--ms-${index + 1})` }} /><b>{letter(index)}</b> {shortFundName(read('fundfull:' + code).value?.name ?? `Fund ${code}`)}
      <button type="button" className="ms-plain" disabled={codes.length === 1} aria-label={`Remove ${letter(index)}`} onClick={() => set(codes.filter(other => other !== code))}>Remove</button></span>)}
    {codes.length < MAX_COMPARE && <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Close search' : 'Add a fund'}</button>}</div>
    {adding && <FundSearch onPick={code => set([...codes, code])} />}
    {codes.length < 2 && !adding && <p className="ms-quiet">Add a second fund to compare.</p>}
    {late.length > 0 && <Waiting state={read('fundfull:' + late[0])} what="Fund history" />}
    <Choice label="Period" value={range} onChange={setRange} options={rangeOptions.filter(([id]) => !['1M', '6M'].includes(id))} />
    {funds.length > 1 && !late.length && !result && <p className="ms-quiet">These funds share too few days for this period.</p>}
    {result && <div className="ms-columns">
      <section className="ms-box"><h2>All start at 100 on {formatDay(result.from, now)}</h2>
        <LineChart key={range + codes} label="Funds compared, starting at 100" format={value => formatNumber(value, 0)}
          series={result.rows.map((row, index) => ({ id: row.code, name: letter(index), points: row.points }))} /></section>
      <section className="ms-box"><h2>Side by side</h2><div className="ms-scroll"><table className="ms-table"><thead><tr><th>{range === 'ALL' ? 'Shared history' : range}</th>{result.rows.map((row, index) => <th key={row.code} className="ms-num">{letter(index)}</th>)}</tr></thead><tbody>
        <tr><td>{result.rows[0].yearly ? 'Return a year' : 'Return'}</td>{result.rows.map(row => <td key={row.code} className="ms-num"><Change value={row.gain} /></td>)}</tr>
        <tr><td>Worst fall</td>{result.rows.map(row => <td key={row.code} className="ms-num">{formatNumber(row.fall * 100, 1)}%</td>)}</tr>
        <tr><td>Ups and downs, a year</td>{result.rows.map(row => <td key={row.code} className="ms-num">{row.swings === null ? '–' : `${formatNumber(row.swings * 100, 1)}%`}</td>)}</tr>
        <tr><td>Rs 10,000 a month for 3 years<small className="ms-under">paid in 3,60,000, worth now</small></td>{sip.map((row, index) => <td key={codes[index]} className="ms-num">{row ? formatNumber(row.value, 0) : 'too new'}</td>)}</tr>
      </tbody></table></div><p className="ms-note">Worked out from published NAVs. Past returns do not promise future ones.</p></section>
    </div>}
    <SourceLine states={codes.map(code => read('fundfull:' + code))} />
  </div>;
}

export default function Funds({ sub, itemKey }) {
  if (sub === 'find') return <Find itemKey={itemKey} />;
  if (sub === 'compare') return <Compare itemKey={itemKey} />;
  return <MyFunds key={itemKey} itemKey={itemKey} />;
}
