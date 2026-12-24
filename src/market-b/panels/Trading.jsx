/** Panels with lists: prices, scan results, options and futures. */
import React, { useState } from 'react';
import { query, saveDoc, useData, useDocs } from '../client.js';
import { useMarketB } from '../context.js';
import { formatClock, formatCount, formatNumber, formatPrice, formatSigned } from '../format.js';
import { FIELDS } from '../rules.js';
import { chainColumns, chainFacts, chainRows, LEG, legValue } from './chain.js';
import { ExportButtons } from '../ui/ExportButtons.jsx';
import { Facts, Loaded, Move, Quiet } from '../ui/Parts.jsx';
import { Search } from '../ui/Search.jsx';
import { ShareTable } from '../ui/ShareTable.jsx';
import { Table } from '../ui/Table.jsx';

const LIVE_COLUMNS = [{ rule: 'PRICE' }, { rule: 'CHANGE' }, { rule: 'VOLUME_X' }];

export function PriceList({ view, listId, onPick, picked }) {
  const lists = useDocs('list'), list = lists.find(item => item.id === listId) ?? lists[0];
  const [adding, setAdding] = useState(false);
  if (!list) return <Quiet>Getting your lists</Quiet>;
  const save = keys => saveDoc('list', list.id, { name: list.name, keys }).catch(() => {});
  return <>
    {adding && <Search autoFocus label={`Add to ${list.name}`} placeholder="Add a symbol" onPick={item => save([...new Set([...list.keys, item.key])])} />}
    <ShareTable view={view} name={list.name} keys={list.keys} columns={LIVE_COLUMNS} onPick={row => onPick(row.key)} picked={picked} empty="This list is empty. Add a symbol."
      extra={adding ? [{ id: 'remove', label: '', plain: true, get: () => null, render: row => <button type="button" aria-label={`Remove ${row.symbol}`} onClick={event => { event.stopPropagation(); save(list.keys.filter(key => key !== row.key)); }}>Remove</button> }] : []}
      tools={<button type="button" aria-pressed={adding} onClick={() => setAdding(!adding)}>{adding ? 'Done' : '+ Add'}</button>} />
  </>;
}

const scanColumns = (scan, rows) => [
  { id: 'symbol', label: 'Symbol', kind: 'text', get: row => row.symbol, render: row => <span title={row.name}>{row.symbol}</span> },
  ...scan.columns.map((rule, index) => { const field = FIELDS.get(rule); return { id: `${index}-${rule}`, label: scan.labels?.[rule] || (field?.short ?? rule), title: field?.label ?? rule, kind: field?.kind ?? 'number', digits: !field && rows.every(row => row.values[index] === null || Number.isInteger(row.values[index])) ? 0 : undefined, get: row => row.values[index] }; }),
  { id: 'since', label: 'Since', kind: 'time', get: row => row.since },
];
/** The answer to one rule. Asked again whenever new prices for all shares arrive. */
export function ScanTable({ scan, onPick, picked, limit = 200, tools, brief }) {
  const state = useData(query('/scan', { id: scan.id, rule: scan.rule, universe: scan.universe, columns: scan.columns, sort: scan.sort, down: scan.down, limit }), { on: 'scans' });
  return <Loaded state={state} what="results">{result => {
    const rows = brief ? result.rows.slice(0, brief) : result.rows, columns = scanColumns(scan, result.rows);
    return <>
      <p className="ms-source">{result.found} of {formatNumber(result.looked, 0)} shares. {result.at ? `${result.source}, ${formatClock(result.at)}` : 'Waiting for the first prices'}{state.error && `. ${state.error.message}`}</p>
      <Table label={scan.name} columns={columns} rows={rows} onPick={onPick && (row => onPick(row.key))} picked={picked} empty="No share matches right now." />
      {result.rows.length > 0 && <div className="mb-tools">{!brief && tools?.(result)}<ExportButtons name={scan.name} columns={columns} rows={result.rows} /></div>}
    </>;
  }}</Loaded>;
}
export function ScanPanel({ scanId, onPick, picked }) {
  const { data } = useData('/scans', { on: 'doc' }), scan = data?.scans.find(item => item.id === scanId) ?? data?.scans[0];
  return scan ? <ScanTable scan={scan} onPick={onPick} picked={picked} brief={12} /> : <Quiet>Getting scans</Quiet>;
}

const legText = (leg, id) => { const value = legValue(leg, id), kind = LEG[id][1]; return kind === 'count' ? formatCount(value) : kind === 'change' ? <Move value={value} digits={0} /> : kind === 'price' ? formatPrice(value) : formatNumber(value, id === 'gamma' ? 4 : id === 'iv' ? 1 : 2); };

/** Calls on the left, puts on the right, the strike in the middle. Shaded strikes are in the money. */
export function ChainTable({ chain, around = 10, columns = ['oi', 'oiChange', 'iv', 'delta', 'ltp'] }) {
  const { strikes, figures } = chain, middle = strikes.findIndex(row => row.strike === figures.atm);
  const rows = around ? strikes.slice(Math.max(0, middle - around), middle + around + 1) : strikes;
  const most = Math.max(1, ...rows.flatMap(row => [row.call.oi ?? 0, row.put.oi ?? 0]));
  const puts = [...columns].reverse();
  const cell = (leg, id, side) => <td key={id} data-side={id === 'oi' ? (side === 'call' ? 'sell' : 'buy') : undefined} style={id === 'oi' ? { '--mb-share': (leg.oi ?? 0) / most } : undefined}>{legText(leg, id)}</td>;
  return <div className="mb-scroll" tabIndex={0} role="region" aria-label="Option chain"><table className="mb-table mb-chain">
    <thead><tr><th colSpan={columns.length}>Calls</th><th>Strike</th><th colSpan={columns.length}>Puts</th></tr>
      <tr>{columns.map(id => <th key={id}>{LEG[id][0]}</th>)}<th aria-label="Strike" />{puts.map(id => <th key={id}>{LEG[id][0]}</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={row.strike} data-atm={row.strike === figures.atm || undefined}>
      {columns.map(id => <React.Fragment key={id}>{cell(row.call, id, 'call')}</React.Fragment>)}
      <th scope="row">{formatNumber(row.strike, row.strike % 1 ? 1 : 0)}</th>
      {puts.map(id => <React.Fragment key={id}>{cell(row.put, id, 'put')}</React.Fragment>)}
    </tr>)}</tbody></table></div>;
}
const NIFTY = 'NSE_INDEX|Nifty 50';
export function OptionsPanel({ symbol }) {
  const { session } = useMarketB(), unders = useData('/options').data?.unders;
  const key = unders?.some(row => row.key === symbol) ? symbol : NIFTY;
  const expiry = useData('/options/expiries?key=' + encodeURIComponent(key)).data?.[0];
  const state = useData(expiry ? `/options/chain?key=${encodeURIComponent(key)}&expiry=${expiry}` : null, { every: session?.phase === 'closed' ? 0 : 10_000 });
  return <Loaded state={state} what="options">{chain => <>
    <p className="ms-source">{unders?.find(row => row.key === key)?.name}, spot {formatPrice(chain.spot)}, {formatClock(chain.at)}{chain.stale && `. ${chain.stale}`}</p>
    <Facts items={chainFacts(chain.figures)} /><ChainTable chain={chain} around={5} columns={['oi', 'iv', 'ltp']} />
    <div className="mb-tools"><ExportButtons name="options" columns={chainColumns(['oi', 'iv', 'ltp'])} rows={chainRows(chain)} /></div>
  </>}</Loaded>;
}

/** RELIANCE FUT 29 DEC 26 becomes RELIANCE 29 Dec. */
const contractName = text => text.replace(/ FUT (\d+) (\w)(\w+) \d+$/, (_, day, first, rest) => ` ${day} ${first}${rest.toLowerCase()}`);
const FUTURE_COLUMNS = [
  { id: 'symbol', label: 'Contract', kind: 'text', get: row => row.symbol, render: row => contractName(row.symbol) }, { id: 'ltp', label: 'LTP', kind: 'price', get: row => row.ltp }, { id: 'change', label: 'Chg', kind: 'change', get: row => row.change },
  { id: 'oi', label: 'Open interest', kind: 'count', get: row => row.oi }, { id: 'oiChange', label: 'OI chg', kind: 'change', digits: 1, get: row => row.oiChange },
  { id: 'over', label: 'Over spot', kind: 'number', get: row => row.over, render: row => (row.over === null ? '–' : formatSigned(row.over, 2)) }, { id: 'volume', label: 'Volume', kind: 'count', get: row => row.volume }, { id: 'lot', label: 'Lot', kind: 'count', get: row => row.lot },
  { id: 'reading', label: 'Reading', kind: 'text', get: row => row.reading },
];
export function FuturesTable({ rows, onPick, picked }) {
  if (rows.length && rows.every(row => row.ltp === null)) return <Quiet>Prices of futures come from Upstox. Add your token in Data &gt; Settings.</Quiet>;
  return <><Table label="Futures" columns={FUTURE_COLUMNS} rows={rows} sort={{ id: 'oi', down: true }} onPick={row => onPick(row.key)} picked={picked} empty="No futures here yet. They arrive with your Upstox token." />
    <div className="mb-tools"><ExportButtons name="Futures" columns={FUTURE_COLUMNS} rows={rows} /></div></>;
}
