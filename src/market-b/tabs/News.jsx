import React, { useDeferredValue, useMemo, useState } from 'react';
import { useData, useDoc } from '../client.js';
import { useMarketB } from '../context.js';
import { alertAbout, dayBefore, pageOf } from '../address.js';
import { eventColumns } from '../columns.js';
import { dayText, formatDay, formatNumber, formatSigned, formatWhen, NONE } from '../format.js';
import { istDate } from '../../market-s/refresh/nseClock.js';
import { Box } from '../ui/Box.jsx';
import { ExportButtons } from '../ui/ExportButtons.jsx';
import { Dialog, Facts, Loaded, Move, Problem, Quiet } from '../ui/Parts.jsx';
import { Table } from '../ui/Table.jsx';
import { TimeLine } from '../ui/TimeLine.jsx';

const TOPICS = [['mine', 'Mine'], ['', 'All'], ['markets', 'Markets'], ['economy', 'Economy'], ['gold', 'Gold, oil'], ['funds', 'Funds'], ['official', 'Official']];
function Feed() {
  const { now, go } = useMarketB(), [kept, keep] = useDoc('view', 'news', { topic: '' }), [text, setText] = useState(''), words = useDeferredValue(text.trim()), topic = kept.topic ?? '';
  const state = useData('/news?' + new URLSearchParams({ limit: 200, ...(topic === 'mine' ? { who: 'mine' } : topic ? { topic } : {}), ...(words ? { q: words } : {}) }), { on: 'world job', every: 300_000 });
  return <Box><div className="mb-tools"><div className="ms-choice" role="group" aria-label="Show">{TOPICS.map(([id, name]) => <button key={name} type="button" aria-pressed={topic === id} onClick={() => keep({ topic: id })}>{name}</button>)}</div><input type="search" aria-label="Search the news" placeholder="Search the news" value={text} onChange={event => setText(event.target.value)} />
    {words && <button type="button" onClick={() => go(alertAbout({ scope: 'news', target: words, repeat: 'every', name: `News with "${words}"`, official: topic === 'official' }))}>Alert me on these words</button>}</div>
    <Loaded state={state} what="the news">{rows => (rows.length ? <ul className="mb-feed">{rows.map(row => <li key={row.id}><time className="ms-quiet">{formatWhen(row.t, now)}</time><a href={row.url} target="_blank" rel="noreferrer noopener">{row.title}</a><span className="mb-tools">{row.shares.map(share => <button key={share.key} type="button" className="mb-link" onClick={() => go(pageOf(share.key))}>{share.symbol}</button>)}</span><small>{row.source}</small></li>)}</ul>
      : <Quiet>{words ? `No story in the last 90 days has "${words}".` : topic === 'mine' ? 'No story names a share or fund you own or keep on a list.' : 'No stories yet. They arrive every five minutes.'}</Quiet>)}</Loaded></Box>;
}

const day = value => (/^\d{4}-\d{2}-\d{2}/.test(value ?? '') ? value.slice(0, 10) : null), num = value => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));
const band = row => (num(row.maximum_price) === null ? NONE : num(row.minimum_price) === num(row.maximum_price) || num(row.minimum_price) === null ? formatNumber(num(row.maximum_price), 0) : `${formatNumber(num(row.minimum_price), 0)} to ${formatNumber(num(row.maximum_price), 0)}`);
const dayColumn = (id, label, field) => ({ id, label, kind: 'text', get: row => day(row[field]), render: (row, value) => (value ? formatDay(value) : NONE) });
const ISSUE = [{ id: 'name', label: 'Company', kind: 'text', get: row => row.name }, { id: 'type', label: 'Board', kind: 'text', get: row => (row.issue_type === 'sme' ? 'Small firm' : 'Main') }, { id: 'price', label: 'Price band, Rs', kind: 'number', get: row => num(row.maximum_price), render: band }, { id: 'size', label: 'Size, Rs crore', kind: 'number', digits: 0, get: row => num(row.issue_size) }];
const BIDS = { id: 'bids', label: 'Bids', title: 'How many times the shares on offer were asked for', kind: 'times', get: row => num(row.total_subscription) };
const LISTS = [['open', 'Open now', [...ISSUE, dayColumn('closes', 'Closes', 'bidding_end_date'), BIDS], 'No issue is open today.'], ['upcoming', 'Coming', [...ISSUE, dayColumn('opens', 'Opens', 'bidding_start_date'), dayColumn('closes', 'Closes', 'bidding_end_date')], 'None announced.'], ['closed', 'Closed, not listed yet', [...ISSUE, dayColumn('closed', 'Closed', 'bidding_end_date'), BIDS], 'None waiting.'], ['listed', 'Listed', [...ISSUE, dayColumn('closed', 'Closed', 'bidding_end_date'), BIDS, { id: 'opened', label: 'Listed at, Rs', kind: 'number', digits: 2, get: row => num(row.listing_price) }, { id: 'gain', label: 'Against its price', kind: 'change', digits: 1, get: row => { const paid = num(row.cut_off_price) ?? num(row.maximum_price); return num(row.listing_price) && paid ? (num(row.listing_price) / paid - 1) * 100 : null; } }], 'None yet.']];
function Ipo({ item }) {
  const { go, now } = useMarketB(), state = useData('/ipos', { on: 'job' }), open = id => go({ tab: 'news', sub: 'ipo', item: id });
  return <><Loaded state={state} what="the IPO list">{all => (all.length ? <>{LISTS.map(([status, title, columns, empty]) => { const rows = all.filter(row => row.status === status).map(row => ({ ...row, key: row.id })).sort((a, b) => String(b.bidding_end_date).localeCompare(String(a.bidding_end_date)) * (status === 'listed' || status === 'closed' ? 1 : -1)); return <Box key={status} title={title} className={status === 'listed' ? 'mb-short' : ''}><Table label={title} columns={columns} rows={rows} empty={empty} onPick={row => open(row.id)} toneOf={row => (status === 'open' && day(row.bidding_end_date) === istDate(now) ? 'notice' : undefined)} />{rows.length > 0 && <div className="mb-tools"><ExportButtons name={`ipo-${status}`} columns={columns} rows={rows} /></div>}</Box>; })}<p className="ms-source">From Upstox, read {formatWhen(Math.max(...all.map(row => row.t)), now)}. A marked row closes today. Bids above 1x mean more was asked for than is on offer.</p></>
    : <Quiet>The IPO list comes from Upstox at 09:05, 13:05 and 17:05, once your token is in place.</Quiet>)}</Loaded>{item && <Issue key={item} id={item} onClose={() => go({ tab: 'news', sub: 'ipo' })} />}</>;
}
function Issue({ id, onClose }) {
  const { go } = useMarketB(), state = useData('/ipos/' + encodeURIComponent(id));
  return <Dialog title={state.data?.name ?? 'IPO'} wide onClose={onClose}><Loaded state={state} what="this issue">{row => { const listed = num(row.listing_price), asked = num(row.cut_off_price) ?? num(row.maximum_price), lot = num(row.lot_size) ?? num(row.minimum_quantity), when = row.timeline ?? {}, date = value => (day(value) ? formatDay(day(value)) : null), waiting = ['open', 'upcoming'].includes(row.status); return <>
    <Facts items={[['Price band, Rs', band(row)], ['One lot', lot ? `${formatNumber(lot, 0)} shares${asked ? `, Rs ${formatNumber(lot * asked, 0)}` : ''}` : null], ['Size', num(row.issue_size) ? `Rs ${formatNumber(num(row.issue_size), 0)} crore` : null], ['Bids', num(row.total_subscription) === null ? null : `${formatNumber(num(row.total_subscription), 2)}x`], ['Opens', date(row.bidding_start_date ?? when.application_start_date)], ['Closes', date(row.bidding_end_date ?? when.application_end_date)], ['Shares given out', date(when.allotment_date)], ['Lists on the exchange', date(when.listing_date)], ...(listed ? [['Listed at', `Rs ${formatNumber(listed, 2)}`], ['Against the issue price', asked ? <Move key="m" value={(listed / asked - 1) * 100} /> : null]] : []), ['Business', row.industry ?? null]]} />
    {row.problem && <Problem error={{ message: row.problem }}>Some details are missing.</Problem>}
    <div className="mb-tools">{waiting && <button type="button" onClick={() => go(alertAbout({ scope: 'ipo', target: id, repeat: 'once', name: `${row.name} IPO closes today` }))}>Alert me on the last day</button>}{/^https:\/\//.test(row.rhp_url ?? '') && <a className="ms-button" href={row.rhp_url} target="_blank" rel="noreferrer noopener">Offer document</a>}</div></>; }}</Loaded></Dialog>;
}

const PERIOD = period => new Date(Date.UTC(Math.floor(period / 100), period % 100 - 1, 1)).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const RESULT = [
  { id: 'symbol', label: 'Share', kind: 'text', get: row => row.symbol, render: row => <span title={row.name}>{row.symbol}</span> }, { id: 'period', label: 'Quarter to', kind: 'number', get: row => row.period, render: row => PERIOD(row.period) }, { id: 'newOn', label: 'Seen here', title: 'The day this quarter first appeared in the source', kind: 'day', get: row => row.newOn },
  { id: 'sales', label: 'Sales, Rs crore', kind: 'number', digits: 0, get: row => row.sales }, { id: 'salesYear', label: 'On a year ago', kind: 'change', digits: 1, get: row => row.salesYear }, { id: 'salesBefore', label: 'On the quarter before', kind: 'change', digits: 1, get: row => row.salesBefore },
  { id: 'profit', label: 'Profit, Rs crore', kind: 'number', digits: 0, get: row => row.profit }, { id: 'profitYear', label: 'On a year ago', kind: 'change', digits: 1, get: row => row.profitYear }, { id: 'profitBefore', label: 'On the quarter before', kind: 'change', digits: 1, get: row => row.profitBefore }, { id: 'profitWas', label: 'Profit a year ago', kind: 'number', digits: 0, get: row => row.profitWas },
];
const WHO = [['mine', 'My shares'], ['all', 'All I have']];
const Who = ({ value, onChange }) => <div className="ms-choice" role="group" aria-label="Which shares">{WHO.map(([id, name]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}</div>;
function Results() {
  const { go } = useMarketB(), [who, setWho] = useState('mine'), state = useData('/results?who=' + who, { on: 'company', every: 600_000 });
  return <Box title="Quarterly results"><div className="mb-tools"><Who value={who} onChange={setWho} /></div><Loaded state={state} what="results">{({ rows, shares, waiting, token }) => <><Table label="Quarterly results" columns={RESULT} rows={rows} onPick={row => go(pageOf(row.key))} empty={!shares ? 'Put shares on a list or in your portfolio, and their results show up here.' : token === false ? 'Company figures come from Upstox, once your token is in place.' : waiting ? `Getting the figures of ${waiting} shares.` : 'The source has no quarters for these shares.'} />
    {rows.length > 0 && <div className="mb-tools"><ExportButtons name="results" columns={RESULT} rows={rows} /></div>}<p className="ms-source">{rows.length} of {shares} shares{waiting && token !== false ? `, ${waiting} still on their way` : ''}. No source Market_B may use lists the dates of coming results, so a quarter shows up here once it is out.</p></>}</Loaded></Box>;
}
function Events() {
  const { now, go } = useMarketB(), [who, setWho] = useState('mine'), state = useData('/events?who=' + who, { on: 'company' }), today = Number(istDate(now).replaceAll('-', ''));
  return <><div className="mb-tools"><Who value={who} onChange={setWho} /></div><Loaded state={state} what="company events">{({ rows, shares, waiting }) => { const list = rows.map((row, index) => ({ ...row, key: row.key + index, share: row.key })), later = list.filter(row => row.day >= today), past = list.filter(row => row.day < today).reverse(), columns = eventColumns(true), pick = row => go(pageOf(row.share)); return <>
    <Box title="Coming"><Table label="Coming events" columns={columns} rows={later} onPick={pick} empty={shares ? 'None announced.' : 'Put shares on a list or in your portfolio first.'} /></Box><Box title="The last 13 months"><Table label="Past events" columns={columns} rows={past} onPick={pick} empty="None." />{past.length > 0 && <div className="mb-tools"><ExportButtons name="company-events" columns={columns} rows={[...later, ...past]} /></div>}</Box>
    <p className="ms-source">From NSE, for {shares} shares{waiting ? `. ${waiting} are still on their way` : ''}. The ex-date is the first day a buyer no longer gets it.</p></>; }}</Loaded></>;
}

const FLOWS = [['fii|NSE_EQ|CASH', 'Foreign funds, shares'], ['dii|NSE_EQ|CASH', 'Indian funds, shares'], ['fii|NSE_FO|INDEX_FUTURES', 'Foreign, index futures'], ['fii|NSE_FO|INDEX_OPTIONS', 'Foreign, index options'], ['fii|NSE_FO|STOCK_FUTURES', 'Foreign, stock futures'], ['fii|NSE_FO|STOCK_OPTIONS', 'Foreign, stock options']];
const net = (row, kind) => (row[kind] ? row[kind].buy - row[kind].sell : null);
const FLOW_COLUMNS = [{ id: 'day', label: 'Day', kind: 'day', get: row => row.day, render: row => formatDay(dayText(row.day)) }, ...FLOWS.map(([kind, label]) => ({ id: kind, label, kind: 'number', digits: 0, get: row => net(row, kind), render: (row, value) => (value === null ? NONE : <span className="ms-change" data-dir={value > 0 ? 'up' : 'down'}>{formatSigned(value, 0)}</span>) }))];
const SPANS = [[1 / 12, '1M'], [0.25, '3M'], [0.5, '6M'], [1, '1Y'], [0, 'All']];
function Flows() {
  const { now } = useMarketB(), state = useData('/flows', { on: 'job' }), [span, setSpan] = useState(0.25), held = state.data, from = dayBefore(span, now);
  const rows = useMemo(() => { const days = new Map(); for (const { kind, day: at, buy, sell } of held ?? []) if (at >= from) { if (!days.has(at)) days.set(at, { key: String(at), day: at }); days.get(at)[kind] = { buy, sell }; } return [...days.values()].sort((a, b) => b.day - a.day); }, [held, from]);
  const lines = useMemo(() => FLOWS.slice(0, 2).map(([kind, name], index) => { let total = 0; return { id: kind, name, colour: index + 1, points: [...rows].reverse().filter(row => row[kind]).map(row => { total += net(row, kind); return { time: dayText(row.day), value: Math.round(total) }; }) }; }), [rows]);
  return <Loaded state={state} what="the flows">{all => (all.length ? <><Box title="Bought less sold, added up over the period, Rs crore"><div className="mb-tools"><div className="ms-choice" role="group" aria-label="Period">{SPANS.map(([value, name]) => <button key={name} type="button" aria-pressed={span === value} onClick={() => setSpan(value)}>{name}</button>)}</div></div>{rows.length > 1 ? <TimeLine tall lines={lines} digits={0} baseline={0} label="Foreign and Indian funds, added up" /> : <Quiet>Too few days in this period.</Quiet>}</Box>
    <Box title="Day by day, bought less sold, Rs crore"><Table label="Flows by day" columns={FLOW_COLUMNS} rows={rows} /><div className="mb-tools"><ExportButtons name="fii-dii" columns={FLOW_COLUMNS} rows={rows} /></div><p className="ms-source">From Upstox at 18:45 and 20:45 on trading days, since April 2026.</p></Box></>
    : <Quiet>These come from Upstox at 18:45 and 20:45 on trading days, once your token is in place.</Quiet>)}</Loaded>;
}
const VIEWS = { feed: Feed, ipo: Ipo, results: Results, events: Events, flows: Flows };
export default function News({ sub, item }) { const View = VIEWS[sub] ?? Feed; return <div className="ms-stack"><View item={item} /></div>; }
