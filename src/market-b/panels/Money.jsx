/** Panels about what you own, and the wider market around it. */
import React, { useMemo } from 'react';
import { useData, useDoc, useDocs, useQuotes } from '../client.js';
import { useMarketB } from '../context.js';
import { isFund, pageOf } from '../address.js';
import { dayText, directionOf, formatDay, formatMove, formatNumber, formatSigned, formatWhen, moveOf } from '../format.js';
import { liveHoldings, totalsOf } from '../portfolioMath.js';
import { Facts, Loaded, Quiet } from '../ui/Parts.jsx';
import { ShareTable } from '../ui/ShareTable.jsx';
import { Table } from '../ui/Table.jsx';

const HOLDING = [{ id: 'symbol', label: 'Holding', kind: 'text', get: row => row.symbol }, { id: 'value', label: 'Value, Rs', kind: 'number', digits: 0, get: row => row.value }, { id: 'move', label: 'Today', kind: 'change', get: row => row.move }, { id: 'gain', label: 'Gain', kind: 'change', digits: 1, get: row => row.gainShare }];
const GoTo = ({ text, address }) => { const { go } = useMarketB(); return <div className="mb-tools"><button type="button" onClick={() => go(address)}>{text}</button></div>; };
export function PortfolioPanel({ onPick, picked }) {
  const state = useData('/portfolio', { on: 'trades funds', every: 60_000 }), data = state.data, quote = useQuotes(useMemo(() => [...new Set((data?.holdings ?? []).flatMap(row => row.feed?.keys ?? []))], [data]));
  return <Loaded state={state} what="your portfolio">{all => { if (!all.count) return <><Quiet>Nothing here yet.</Quiet><GoTo text="Put in what you own" address={{ tab: 'portfolio', sub: 'holdings' }} /></>;
    const rows = liveHoldings(all.holdings, quote), totals = totalsOf(rows); return <>
      <Facts items={[['Value, Rs', formatNumber(totals.value, 0)], ['Today, Rs', <span key="t" className="ms-change" data-dir={directionOf(totals.today)}>{formatSigned(totals.today, 0)}</span>], ['Gain, Rs', <span key="g" className="ms-change" data-dir={directionOf(totals.gain)}>{formatSigned(totals.gain, 0)}</span>], ['A year (XIRR)', all.totals.xirr === null ? null : formatMove(all.totals.xirr * 100, 1)]]} />
      <Table label="My portfolio" file="holdings" columns={HOLDING} rows={rows} sort={{ id: 'value', down: true }} picked={picked} onPick={row => { if (row.feed?.keys.length === 1) onPick(row.key); }} /></>; }}</Loaded>;
}
/** One tile for each industry. The colour is stronger the bigger the move, and the figure always says it too. */
export function SectorMap({ onPick, picked }) {
  const state = useData('/sectors', { on: 'job' }), sectors = state.data, quote = useQuotes(useMemo(() => (sectors ?? []).map(row => row.key), [sectors]));
  const rows = (sectors ?? []).map(row => ({ ...row, move: moveOf(quote(row.key)) })).sort((a, b) => (b.move ?? -99) - (a.move ?? -99));
  return <Loaded state={state} what="the sectors">{() => (rows.length ? <div className="mb-map-tiles">{rows.map(row => <button key={row.key} type="button" aria-pressed={picked === row.key} data-dir={directionOf(row.move)} style={{ '--mb-share': `${Math.min(45, 8 + Math.abs(row.move ?? 0) * 18)}%` }} onClick={() => onPick(row.key)}><span>{row.name}</span><strong>{formatMove(row.move)}</strong></button>)}</div> : <Quiet>Sector indices arrive with the symbol lists at 08:30.</Quiet>)}</Loaded>;
}
const PAIRS = { pairs: ['USD', 'OMR', 'EUR', 'GBP', 'AED'].map(code => `FX|${code}/INR`), metals: ['METAL|XAU', 'METAL|XAG'] }, RATE = [{ rule: 'PRICE', label: 'Rate' }, { rule: 'CHANGE' }, { rule: 'YEAR' }];
/** The pairs and metals you chose under Currency+ > Board. */
export function CurrencyPanel({ view, onPick, picked }) {
  const [kept] = useDoc('view', 'currency', PAIRS), chosen = { ...PAIRS, ...kept };
  return <ShareTable view={view} name="Currency" keys={[...chosen.pairs, ...chosen.metals]} columns={RATE} onPick={row => onPick(row.key)} picked={picked} empty="Choose pairs under Currency+ > Board." />;
}
const NAV = [{ rule: 'PRICE', label: 'NAV' }, { rule: 'CHANGE' }, { rule: 'YEAR' }, { rule: 'YEAR3' }];
/** Funds you own, have a goal for, or keep on a list. */
export function FundsPanel({ view }) {
  const { go } = useMarketB(), goals = useDocs('goal'), lists = useDocs('list'), owned = useData('/portfolio', { on: 'trades' }).data?.holdings ?? [];
  const keys = [...new Set([...owned.map(row => row.key), ...goals.map(goal => goal.key), ...lists.flatMap(list => list.keys)].filter(isFund))];
  return keys.length ? <ShareTable view={view} name="My funds" keys={keys} columns={NAV} onPick={row => go(pageOf(row.key))} /> : <><Quiet>No funds yet. Add one to a list, a goal or your portfolio.</Quiet><GoTo text="Find a fund" address={{ tab: 'funds', sub: 'all' }} /></>;
}
const net = (rows, day, who) => { const row = rows.find(each => each.day === day && each.kind === `${who}|NSE_EQ|CASH`); return row ? row.buy - row.sell : null; };
const FLOW = [{ id: 'day', label: 'Day', kind: 'day', get: row => row.day, render: row => formatDay(dayText(row.day)) }, ...[['fii', 'Foreign funds'], ['dii', 'Indian funds']].map(([id, label]) => ({ id, label, kind: 'number', digits: 0, get: row => row[id], render: (row, value) => <span className="ms-change" data-dir={directionOf(value)}>{formatSigned(value, 0)}</span> }))];
export function FlowsPanel() {
  const state = useData('/flows', { on: 'job' });
  return <Loaded state={state} what="the flows">{all => { const days = [...new Set(all.filter(row => /CASH$/.test(row.kind)).map(row => row.day))].slice(0, 15); return <><Table label="FII and DII" file="fii-dii" columns={FLOW} rows={days.map(day => ({ key: String(day), day, fii: net(all, day, 'fii'), dii: net(all, day, 'dii') }))} empty="These come at 18:45 on trading days, with your Upstox token." />{days.length > 0 && <p className="ms-source">Shares bought less sold, Rs crore.</p>}</>; }}</Loaded>;
}
export function AlertsPanel() {
  const { now } = useMarketB(), state = useData('/alerts', { on: 'alert' });
  return <Loaded state={state} what="alerts">{({ log }) => { const rows = log.filter(row => row.t > now - 86_400_000); return rows.length ? <ul className="mb-stories">{rows.map(row => <li key={row.id}><span>{row.title}</span><small>{formatWhen(row.t, now)}{row.detail ? `. ${row.detail}` : ''}</small></li>)}</ul> : <Quiet>None in the last 24 hours.</Quiet>; }}</Loaded>;
}
