import React, { useMemo, useState } from 'react';
import { query, useData, useDoc } from '../client.js';
import { useMarketB } from '../context.js';
import { dayBefore, pageOf, percent, PERIODS } from '../address.js';
import { dayText, formatDay, formatNumber } from '../format.js';
import { Box } from '../ui/Box.jsx';
import { ExportButtons } from '../ui/ExportButtons.jsx';
import { plainColumns } from '../exportRows.js';
import { Loaded, Quiet } from '../ui/Parts.jsx';
import { Search } from '../ui/Search.jsx';
import { ShareTable } from '../ui/ShareTable.jsx';
import { TimeLine } from '../ui/TimeLine.jsx';

/** Symbols of any kind from one starting point. Which ones, and how far back, stays as you left it. */
export function Compare({ id, start, most, columns, only, placeholder }) {
  const { now, go } = useMarketB(), [kept, keep] = useDoc('view', id, start);
  const [adding, setAdding] = useState(false);
  const { keys, years } = kept, from = dayBefore(years, now);
  const state = useData(keys.length ? query('/compare', { keys, from }) : null, { every: 600_000 });
  const lines = useMemo(() => (state.data?.lines ?? []).map((line, index) => ({ id: line.key, name: line.symbol, colour: index % 4 + 1, dash: Math.floor(index / 4), points: line.points.map((value, at) => ({ time: dayText(state.data.days[at]), value })) })), [state.data]);
  const of = new Map((state.data?.lines ?? []).map(line => [line.key, line]));
  const extra = [
    { id: 'gain', label: 'In this period', kind: 'change', get: row => percent(of.get(row.key)?.gain) }, { id: 'yearly', label: 'A year', title: 'Growth a year over this period', kind: 'change', get: row => percent(of.get(row.key)?.yearly) },
    { id: 'fall', label: 'Worst fall', kind: 'change', digits: 0, get: row => percent(of.get(row.key)?.fall) }, { id: 'swings', label: 'Swings', title: 'How much it moves around in a year', kind: 'percent', digits: 0, get: row => percent(of.get(row.key)?.swings) },
    { id: 'gone', label: '', plain: true, get: () => null, render: row => <button type="button" aria-label={`Remove ${row.symbol}`} onClick={event => { event.stopPropagation(); keep({ ...kept, keys: keys.filter(key => key !== row.key) }); }}>Remove</button> },
  ];
  return <>
    <Box title="Everything starts at 100">
      <div className="mb-tools">
        <div className="ms-choice" role="group" aria-label="Period">{PERIODS.map(([value, text]) => <button key={text} type="button" aria-pressed={years === value} onClick={() => keep({ ...kept, years: value })}>{text}</button>)}</div>
        {adding ? <Search autoFocus only={only} label="Add to the comparison" placeholder={placeholder} onPick={item => { setAdding(false); keep({ ...kept, keys: [...new Set([...keys, item.key])].slice(0, most) }); }} /> : <button type="button" disabled={keys.length >= most} onClick={() => setAdding(true)}>+ Add, up to {most}</button>}
      </div>
      {!keys.length ? <Quiet>Add something to compare.</Quiet> : <Loaded state={state} what="price histories">{data => <>
        {lines.length && data.days.length ? <TimeLine tall lines={lines} digits={1} label="Growth of each, starting at 100" baseline={100} /> : <Quiet>These have no days in common.</Quiet>}
        {data.from && <p className="ms-source">From {formatDay(dayText(data.from))} to {formatDay(dayText(data.to))}, the days they share.{new Set(data.lines.map(line => line.first)).size > 1 && data.from > from + 10 ? ` The youngest starts then: ${data.lines.reduce((last, line) => (line.first > last.first ? line : last)).symbol}.` : ''}{data.failed.length > 0 && ` No history for ${data.failed.length}.`}</p>}
      </>}</Loaded>}
    </Box>
    {keys.length > 0 && <Box title="Side by side"><ShareTable view={id + '-table'} name="Comparison" keys={keys} columns={columns} extra={extra} onPick={row => go(pageOf(row.key))} /></Box>}
    {state.data?.alike.length > 1 && <Box title="How closely they move together">
      <div className="mb-scroll"><table className="mb-table"><thead><tr><th />{state.data.lines.map(line => <th key={line.key}>{line.symbol}</th>)}</tr></thead>
        <tbody>{state.data.lines.map((line, row) => <tr key={line.key}><th scope="row">{line.symbol}</th>{state.data.alike[row].map((value, column) => <td key={state.data.lines[column].key} style={row === column || value === null ? undefined : { background: `color-mix(in srgb, var(--ms-1) ${Math.round(Math.max(0, value) * 45)}%, transparent)` }}>{row === column ? '' : value === null ? '–' : formatNumber(value, 2)}</td>)}</tr>)}</tbody></table></div><div className="mb-tools"><ExportButtons name="moving-together" columns={plainColumns(['', ...state.data.lines.map(line => line.symbol)])} rows={state.data.lines.map((line, row) => [line.symbol, ...state.data.alike[row]])} /></div>
      <p className="ms-note">1.00 means they rise and fall together, week by week. Near 0 means one tells you little about the other, which spreads risk better.</p></Box>}
  </>;
}
