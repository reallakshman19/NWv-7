import React, { useEffect, useMemo, useState } from 'react';
import { safeId, useData, useDoc, useDocs } from '../client.js';
import { useMarketB } from '../context.js';
import { alertAbout, encoded, isShare } from '../address.js';
import { eventColumns } from '../columns.js';
import { dayText, formatDay, formatNumber, NONE } from '../format.js';
import { News, SymbolHead } from '../panels/Market.jsx';
import { AddToList } from '../parts/AddToList.jsx';
import { Compare } from '../parts/Compare.jsx';
import { Rules } from '../parts/Rules.jsx';
import { Box } from '../ui/Box.jsx';
import { ExportButtons } from '../ui/ExportButtons.jsx';
import { plainColumns } from '../exportRows.js';
import { Loaded, Quiet, Range } from '../ui/Parts.jsx';
import { PriceChart } from '../ui/PriceChart.jsx';
import { Search } from '../ui/Search.jsx';
import { ShareTable } from '../ui/ShareTable.jsx';
import { Table } from '../ui/Table.jsx';
import { TimeLine } from '../ui/TimeLine.jsx';

const INVEST_CHART = { size: 'W', studies: ['sma50'], compare: null }, NO_CASE = { text: '', buyBelow: '', review: '' };
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const periodName = period => `${MONTH_NAMES[period % 100 - 1]} ${Math.floor(period / 100)}`;
const periods = lines => [...new Set(Object.values(lines ?? {}).flatMap(values => Object.keys(values).map(Number)))].sort((a, b) => a - b);
const NO_TOKEN = 'Company figures come from Upstox. Add your token in Data > Settings.';

function Value({ company }) {
  const f = company.figures, yieldNow = f.dividends && f.eps && f.pe ? f.dividends / (f.eps * f.pe) * 100 : null;
  const rows = [
    ['P/E', f.pe, f.sectorPe, '', [f.peLow, f.peMiddle, f.peHigh]], ['P/B', f.pb, f.sectorPb, '', [f.pbLow, f.pbMiddle, f.pbHigh]], ['EV / EBITDA', f.ev, null, ''], ['Dividend yield', yieldNow, null, '%'],
    ['ROCE', f.roce, f.sectorRoce, '%'], ['ROE', f.roe, f.sectorRoe, '%'], ['ROA', f.roa, null, '%'],
  ];
  const lines = useMemo(() => [{ id: 'pe', name: 'P/E', colour: 1, points: company.valued.pe.map(row => ({ time: dayText(row.day), value: row.value })) }], [company.valued.pe]);
  return <>
    <table className="mb-table"><thead><tr><th>Measure</th><th>Now</th><th>Sector</th><th data-kind="text">Own range{f.valuedSince ? ` since ${dayText(f.valuedSince).slice(0, 4)}` : ''}</th></tr></thead><tbody>
      {rows.map(([name, now, sector, unit, own]) => <tr key={name}><th scope="row">{name}</th><td>{now === null || now === undefined ? NONE : formatNumber(now, 1) + unit}</td><td>{sector === null || sector === undefined ? NONE : formatNumber(sector, 1) + unit}</td>
        <td data-kind="text">{own?.[0] > 0 && <span className="mb-own">{formatNumber(own[0], 1)}<Range low={own[0]} high={own[2]} value={now} label={`${name} ${formatNumber(now, 1)}, between ${formatNumber(own[0], 1)} and ${formatNumber(own[2], 1)}, usually ${formatNumber(own[1], 1)}`} />{formatNumber(own[2], 1)}<small>middle {formatNumber(own[1], 1)}</small></span>}</td></tr>)}
    </tbody></table><div className="mb-tools"><ExportButtons name={company.about.symbol + '-value'} columns={plainColumns(['Measure', 'Now', 'Sector', 'Unit', 'Own lowest', 'Own middle', 'Own highest'])} rows={rows.map(([name, now, sector, unit, own]) => [name, now, sector, unit, ...(own ?? [])])} /></div>
    {lines[0].points.length > 11 && <TimeLine lines={lines} digits={1} label="P/E month by month" baseline={f.peMiddle ?? undefined} />}
    <p className="ms-note">Upstox gives today&apos;s P/E and yearly profits. Older values are worked out from those and the price, so they are close, not exact.</p>
  </>;
}
const ROWS = [
  ['Sales', 'income', 'revenue'], ['Operating profit', 'income', 'operating_profit'], ['Net profit', 'income', 'net_profit'], ['Earnings a share, Rs', 'income', 'EPS - Basic'],
  ['Cash from operations', 'cash', 'operating'], ['Cash invested', 'cash', 'investing'], ['All assets', 'balance', 'total_asset'], ['All liabilities', 'balance', 'total_liability'],
];
function Accounts({ company }) {
  const [quarterly, setQuarterly] = useState(false);
  const source = quarterly ? { income: company.quarters } : company, shown = periods(source.income).slice(-8);
  if (!periods(company.income).length) return <Quiet>{company.hasToken ? 'Upstox has no accounts for this company.' : NO_TOKEN}</Quiet>;
  const value = (table, line, period) => source[table]?.[line]?.[period] ?? null;
  const rows = ROWS.map(([name, table, line]) => ({ key: name, name, ...Object.fromEntries(shown.map(period => [period, value(table, line, period)])) })).filter(row => shown.some(period => row[period] !== null));
  const columns = [{ id: 'name', label: 'Rs crore', kind: 'text', plain: true, get: row => row.name }, ...shown.map(period => ({ id: String(period), label: periodName(period), kind: 'number', get: row => row[period] })),
    { id: 'change', label: quarterly ? 'Against the quarter before' : 'Last year', kind: 'change', get: row => { const [now, before] = [row[shown.at(-1)], row[shown.at(-2)]]; return now > 0 && before > 0 ? (now / before - 1) * 100 : null; } }];
  return <>
    <div className="mb-tools"><div className="ms-choice" role="group" aria-label="Period">{[[false, 'Years'], [true, 'Quarters']].map(([id, text]) => <button key={text} type="button" aria-pressed={quarterly === id} onClick={() => setQuarterly(id)}>{text}</button>)}</div><ExportButtons name={company.about.symbol + '-accounts'} columns={columns.map(column => ({ ...column, plain: false }))} rows={rows} /></div>
    <Table label="Accounts" columns={columns} rows={rows} />
    <p className="ms-source">{company.incomeKind === 'standalone' ? 'The company alone.' : 'The whole group.'} Upstox, {company.incomeAt ? formatDay(new Date(company.incomeAt + 330 * 60_000).toISOString().slice(0, 10)) : ''}</p>
  </>;
}
const OWNERS = [['promoters', 'Promoters'], ['fii', 'Foreign funds'], ['mutual_funds', 'Mutual funds'], ['other_dii', 'Other Indian institutions'], ['retail_and_other', 'Everyone else']];
function Owners({ company }) {
  const shown = periods(company.owners); if (!shown.length) return <Quiet>{company.hasToken ? 'Upstox has no owners for this company.' : NO_TOKEN}</Quiet>;
  const last = shown.at(-1), first = shown.find(period => period === last - 100) ?? shown[0];
  return <><table className="mb-table"><thead><tr><th>Who</th><th>{periodName(last)}</th><th>{periodName(first)}</th><th>Change</th></tr></thead><tbody>
    {OWNERS.map(([id, name]) => { const now = company.owners[id]?.[last], before = company.owners[id]?.[first]; return now === undefined ? null : <tr key={id}><th scope="row">{name}</th><td>{formatNumber(now, 1)}%</td><td>{before === undefined ? NONE : formatNumber(before, 1) + '%'}</td><td>{before === undefined ? NONE : `${now - before > 0 ? '+' : ''}${formatNumber(now - before, 1)}`}</td></tr>; })}
  </tbody></table><div className="mb-tools"><ExportButtons name={company.about.symbol + '-owners'} columns={plainColumns(['Who', `${periodName(last)}, %`, `${periodName(first)}, %`])} rows={OWNERS.map(([id, name]) => [name, company.owners[id]?.[last], company.owners[id]?.[first]])} /></div><p className="ms-note">Change is in percentage points.</p></>;
}
function Case({ id }) {
  const [kept, save, ready] = useDoc('note', 'case-' + safeId(id), NO_CASE), set = patch => save({ text: kept.text ?? '', buyBelow: kept.buyBelow ?? '', review: kept.review ?? '', ...patch });
  const { go } = useMarketB();
  return <div key={ready ? 'kept' : 'new'} className="mb-case">
    <textarea aria-label="Why I own it, and what would change my mind" placeholder="Why I own it, and what would change my mind" defaultValue={kept.text} maxLength={20_000} rows={5} onBlur={event => { if (event.target.value !== kept.text) set({ text: event.target.value }); }} />
    <div className="mb-tools"><label>Buy below <input type="number" min="0" step="any" defaultValue={kept.buyBelow} onBlur={event => set({ buyBelow: event.target.value })} /></label><label>Look again on <input type="date" defaultValue={kept.review} onBlur={event => set({ review: event.target.value })} /></label>
      {Number(kept.buyBelow) > 0 && <button type="button" onClick={() => go(alertAbout({ scope: 'symbol', target: id, rule: `PRICE < ${kept.buyBelow}`, repeat: 'once' }))}>Alert me at that price</button>}</div>
  </div>;
}
const PEER_COLUMNS = [{ rule: 'PRICE' }, { rule: 'YEAR' }, { rule: 'YEAR3' }, { rule: 'PE' }, { rule: 'PB' }, { rule: 'ROCE' }, { rule: 'PROFIT_3Y' }];

function Stock({ item }) {
  const { groups, go } = useMarketB(), lists = useDocs('list'), [settings, keep] = useDoc('view', 'invest-chart', INVEST_CHART);
  const symbol = isShare(item) ? item : isShare(groups.A) ? groups.A : lists.flatMap(list => list.keys).find(isShare) ?? 'NSE_EQ|INE002A01018';
  const state = useData('/company?key=' + encoded(symbol)), open = key => go({ tab: 'invest', sub: 'stock', item: key });
  const company = state.data?.key === symbol ? state.data : null;
  return <>
    <div className="mb-tools mb-bar"><SymbolHead symbol={symbol} /><Search only="shares" label="Find a share" placeholder="Find a share" onPick={found => open(found.key)} />
      <AddToList keys={[symbol]} /><button type="button" onClick={() => go({ tab: 'invest', sub: 'compare', item: symbol })}>Compare</button><button type="button" onClick={() => go(alertAbout({ scope: 'symbol', target: symbol, rule: 'CHANGE < -5', repeat: 'daily' }))}>Alert</button></div>
    {company?.problem && <p className="ms-quiet ms-warn" role="status">{company.problem}. Showing what is held.</p>}
    <div className="mb-halves"><Box title="Price since 2000, adjusted for splits and bonuses"><PriceChart tall symbol={symbol} settings={settings} onSettings={keep} /></Box>
      <Box title="Value"><Loaded state={{ ...state, data: company }} what="company figures">{data => (data.paper ? <Quiet>{data.paper}. Accounts and ratios exist for shares only.</Quiet> : data.figures?.pe || data.figures?.roce ? <Value company={data} /> : <Quiet>{data.hasToken ? 'Upstox has no ratios for this company.' : NO_TOKEN}</Quiet>)}</Loaded></Box></div>
    {company && <>
      {!company.paper && <div className="mb-beside"><Box title="Accounts"><Accounts company={company} /></Box><Box title="Owners"><Owners company={company} /></Box></div>}
      <div className="mb-halves"><Box title={company.paper ? 'Payouts' : 'Dividends, bonuses and splits'} className="mb-short"><Table label="Company events" file={company.about.symbol + '-events'} columns={eventColumns(false)} rows={(company.actions ?? []).map((row, index) => ({ ...row, key: index })).reverse()} empty={company.paper ? 'NSE lists none for this one.' : 'NSE lists none for this share.'} /></Box>
        <Box title="My case"><Case key={symbol} id={symbol} />{company.profile?.about && <><h3>About {company.about.name}</h3><p className="ms-note">{[company.profile.sector, company.profile.size].filter(Boolean).join(', ')}. {company.profile.about}</p></>}</Box></div>
      <div className="mb-beside">{!company.paper && <Box title="Others in its line of work">{company.peers.length ? <ShareTable view="peers" name="Peers" keys={[symbol, ...company.peers.filter(key => key !== symbol)]} columns={PEER_COLUMNS} onPick={row => open(row.key)} picked={symbol} /> : <Quiet>{company.hasToken ? 'Upstox names none.' : NO_TOKEN}</Quiet>}</Box>}
        <Box title="News" className="mb-short"><News symbol={symbol} /></Box></div>
    </>}
  </>;
}

const COMPARE_START = { keys: ['NSE_EQ|INE002A01018', 'NSE_EQ|INE040A01034', 'NSE_INDEX|Nifty 50'], years: 3 };
const COMPARE_COLUMNS = [{ rule: 'PRICE' }, { rule: 'CHANGE' }, { rule: 'PE' }, { rule: 'PB' }, { rule: 'ROCE' }, { rule: 'SALES_3Y' }, { rule: 'PROFIT_3Y' }];
function Comparison({ item }) {
  const [kept, keep, ready] = useDoc('view', 'compare', COMPARE_START), { go } = useMarketB();
  // "Compare" on a share's page adds that share and then forgets the address, so a reload doesn't add it back.
  const waiting = item && ready && !kept.keys.includes(item);
  useEffect(() => { if (waiting) keep({ ...kept, keys: [...kept.keys.slice(-9), item] }); if (item && ready) go({ tab: 'invest', sub: 'compare' }); }, [waiting, item, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Compare id="compare" start={COMPARE_START} most={10} columns={COMPARE_COLUMNS} placeholder="Share, index, fund, metal or pair" />;
}

const MEASURES = [['pe', 'P/E'], ['pb', 'P/B'], ['dy', 'Dividend yield, %']];
function IndexValue() {
  const state = useData('/index-value', { on: 'job' }), [chosen, setChosen] = useState('Nifty 50'), [measure, setMeasure] = useState('pe');
  const past = useData(state.data?.rows.length ? '/index-value/' + encoded(chosen) : null);
  const lines = useMemo(() => [{ id: measure, name: MEASURES.find(([id]) => id === measure)[1], colour: 1, points: (past.data ?? []).filter(row => row[measure] > 0).map(row => ({ time: dayText(row.day), value: row[measure] })) }], [past.data, measure]);
  const columns = [
    { id: 'name', label: 'Index', kind: 'text', get: row => row.name }, { id: 'pe', label: 'P/E', kind: 'number', digits: 1, get: row => row.pe }, { id: 'cheaper', label: 'Cheaper than', title: 'Share of the days held on which its P/E was higher than now', kind: 'percent', digits: 0, get: row => row.cheaper, render: row => (row.cheaper === null ? NONE : `${formatNumber(row.cheaper, 0)}% of days`) },
    { id: 'middle', label: 'Middle', kind: 'number', digits: 1, get: row => row.middle }, { id: 'range', label: 'Low to high', plain: true, get: row => `${formatNumber(row.low, 1)} to ${formatNumber(row.high, 1)}`, render: row => <span className="mb-own">{formatNumber(row.low, 1)}<Range low={row.low} high={row.high} value={row.pe} label={`P/E ${formatNumber(row.pe, 1)} between ${formatNumber(row.low, 1)} and ${formatNumber(row.high, 1)}`} />{formatNumber(row.high, 1)}</span> },
    { id: 'pb', label: 'P/B', kind: 'number', digits: 1, get: row => row.pb }, { id: 'dy', label: 'Yield', kind: 'percent', digits: 2, get: row => row.dy }, { id: 'days', label: 'Days held', kind: 'count', get: row => row.days },
  ];
  return <Loaded state={state} what="index values">{({ rows }) => (rows.length ? <div className="mb-beside">
    <Box title="Are indices cheap against their own past?"><Table label="Index value" columns={columns} rows={rows.map(row => ({ ...row, key: row.name }))} sort={{ id: 'cheaper', down: true }} picked={chosen} onPick={row => setChosen(row.name)} />
      <div className="mb-tools"><ExportButtons name="index-value" columns={columns} rows={rows} /></div>
      <p className="ms-source">NSE, {formatDay(dayText(rows[0].day))}. NSE hands out about two years. From now on this PC keeps every day.</p></Box>
    <Box title={chosen} className="mb-stay"><div className="mb-tools"><div className="ms-choice" role="group" aria-label="Measure">{MEASURES.map(([id, text]) => <button key={id} type="button" aria-pressed={measure === id} onClick={() => setMeasure(id)}>{text}</button>)}</div></div>
      {lines[0].points.length > 1 ? <TimeLine tall lines={lines} digits={2} label={`${chosen}, ${lines[0].name}`} baseline={measure === 'pe' ? rows.find(row => row.name === chosen)?.middle : undefined} /> : <Quiet>Getting the past of {chosen}</Quiet>}</Box>
  </div> : <Quiet>Index values arrive from NSE after 18:45 on trading days, and the last two years at 19:00. To get them now, open Data &gt; Jobs and run &quot;Two years of index P/E&quot;.</Quiet>)}</Loaded>;
}

const Screener = () => {
  const { data } = useData('/data', { every: 60_000 }), held = data?.companies.held ?? 0, left = data?.companies.left ?? 0;
  return <Rules screens note={data && data.token.state !== 'ready' ? NO_TOKEN : `Figures held for ${formatNumber(held, 0)} companies.${data?.companies.running ? ` ${formatNumber(left, 0)} more are on their way, the most traded first.` : ''}`} />;
};
const VIEWS = { stock: Stock, screener: Screener, compare: Comparison, value: IndexValue };
export default function Invest({ sub, item }) { const View = VIEWS[sub] ?? Stock; return <View item={item} />; }
