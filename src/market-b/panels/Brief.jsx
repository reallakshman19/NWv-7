/** The day in brief: what the market did, in one panel, for the newest day or one that was kept. */
import React, { useState } from 'react';
import { useData } from '../client.js';
import { dayText, formatClock, formatDay, formatNumber, formatPrice, formatSigned } from '../format.js';
import { Facts, Loaded, Move, Quiet } from '../ui/Parts.jsx';

const crore = value => (value === null || value === undefined ? null : `${formatSigned(value, 0)} Cr`);
/** A few names in one line. Each opens in the panels of the same group. */
const Names = ({ rows, onPick }) => <span className="mb-names">{rows.map(row => <button key={row.key} type="button" className="mb-link" title={row.name} onClick={() => onPick(row.key)}>{row.symbol ?? row.name} <Move value={row.change} digits={1} /></button>)}</span>;
export function BriefPanel({ onPick }) {
  const [day, setDay] = useState(''), state = useData('/brief' + (day ? '?day=' + day : ''), { on: 'board job', every: 300_000 }), brief = state.data;
  return <Loaded state={state} what="the day in brief">{() => <>
    <div className="mb-tools"><strong>{formatDay(dayText(brief.day))}</strong><span className="ms-quiet">{brief.final ? 'after the close' : brief.at ? `so far, ${formatClock(brief.at)}` : 'so far'}</span>
      {brief.days.length > 1 && <label>Day <select value={day} onChange={event => setDay(event.target.value)}><option value="">newest</option>{brief.days.map(value => <option key={value} value={value}>{formatDay(dayText(value))}</option>)}</select></label>}</div>
    {!brief.indices.length ? <Quiet>This fills with the first prices of the day.</Quiet> : <>
      <table className="mb-brief"><tbody>{brief.indices.map(row => <tr key={row.key}><th scope="row"><button type="button" className="mb-link" onClick={() => onPick(row.key)}>{row.name}</button></th><td>{formatPrice(row.price, row.key)}</td><td><Move value={row.change} /></td></tr>)}</tbody></table>
      <Facts items={[
        ...(brief.count ? [['Shares up, down', `${formatNumber(brief.count.up, 0)}, ${formatNumber(brief.count.down, 0)}`], ['New 52-week highs, lows', `${brief.count.highs}, ${brief.count.lows}`]] : []),
        ...(brief.sectors ? [['Best industry', <>{brief.sectors.best.name} <Move value={brief.sectors.best.change} digits={1} /></>], ['Weakest industry', <>{brief.sectors.worst.name} <Move value={brief.sectors.worst.change} digits={1} /></>]] : []),
        ...(brief.flows.foreign !== null || brief.flows.indian !== null ? [['Foreign funds, Rs', crore(brief.flows.foreign)], ['Indian funds, Rs', crore(brief.flows.indian)]] : []),
        ...(brief.nse?.turnover ? [['Shares traded, Rs', `${formatNumber(brief.nse.turnover, 0)} Cr`]] : []), ...(brief.nse?.companies ? [['All companies, Rs', `${formatNumber(brief.nse.companies, 1)} lakh Cr`]] : []),
        ...(brief.mine ? [['What I own', <Move key="m" value={brief.mine.change} />]] : []),
      ]} />
      {[['Biggest rises', brief.up], ['Biggest falls', brief.down], ['Most traded', brief.traded]].map(([title, rows]) => rows.length > 0 && <p key={title} className="mb-line"><small>{title}</small><Names rows={rows} onPick={onPick} /></p>)}
      <p className="ms-source">Worked out on this PC{brief.source ? `, from ${brief.source}` : ''}. Rises and falls are among the 200 most traded shares.</p></>}
  </>}</Loaded>;
}
