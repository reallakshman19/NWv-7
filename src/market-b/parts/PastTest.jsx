import React, { useMemo, useState } from 'react';
import { call, reload, send, useData, useDoc } from '../client.js';
import { percent } from '../address.js';
import { dayText, formatDay, formatMove, formatNumber } from '../format.js';
import { inWords, pastOfRule } from '../rules.js';
import { Box } from '../ui/Box.jsx';
import { Facts, Problem, Quiet } from '../ui/Parts.jsx';
import { Table } from '../ui/Table.jsx';
import { TimeLine } from '../ui/TimeLine.jsx';

const START = { years: 5, hold: 10, stop: '', target: '', cost: 0.3, places: 10, least: 1 };
const PERIODS = [[1, '1Y'], [3, '3Y'], [5, '5Y'], [10, '10Y'], [30, 'Since 2000']];
const WHY = { time: 'Days were over', stop: 'Stop', target: 'Target', open: 'Still held', gone: 'Stopped trading' };
const rupees = value => 'Rs ' + formatNumber(value, 0), move = (value, digits = 1) => formatMove(percent(value), digits);

/** The figures in words first: what became of the money, and whether the rule did more than luck or the market. */
function verdict({ trades, any, account, market }) {
  if (!trades.count) return 'The rule never led to a finished trade in this period.';
  if (trades.count < 30) return `Only ${trades.count} finished trades. That is too few to tell a good rule from luck.`;
  const edge = any === null ? null : trades.mean - any, better = market && account.end > market.end;
  const first = edge === null ? '' : Math.abs(edge) < 0.001 ? 'A trade made about as much as buying any share of this group on any day. ' : `A trade made ${formatNumber(Math.abs(edge) * 100, 1)} points ${edge > 0 ? 'more' : 'less'} than buying any share of this group on any day. `;
  return first + (market ? (better ? 'The account did better than the NIFTY 50.' : 'Simply holding the NIFTY 50 did better.') : '');
}

function Result({ last, onPick }) {
  const { result, spec } = last, { trades, account, market } = result;
  const lines = useMemo(() => [['scan', 'This scan', 1, result.mine], ['nifty', 'NIFTY 50', 2, result.theirs]].filter(([, , , values]) => values).map(([id, name, colour, values]) => ({ id, name, colour, points: values.map((value, at) => ({ time: dayText(result.days[at]), value })) })), [result]);
  if (!result.days.length) return <Quiet>There are no prices for this period yet.</Quiet>;
  const years = [{ id: 'year', label: 'Year', kind: 'text', get: row => String(row.year) }, { id: 'count', label: 'Trades', kind: 'count', get: row => row.count }, { id: 'won', label: 'Won', kind: 'percent', digits: 0, get: row => (row.count ? row.wins / row.count * 100 : null) },
    { id: 'mean', label: 'Average trade', kind: 'change', digits: 1, get: row => percent(row.mean) }, { id: 'account', label: 'Account', kind: 'change', digits: 1, get: row => percent(row.account) }, { id: 'nifty', label: 'NIFTY 50', kind: 'change', digits: 1, get: row => percent(row.nifty) }];
  const list = [{ id: 'symbol', label: 'Symbol', kind: 'text', get: row => row.symbol }, { id: 'from', label: 'Bought', kind: 'day', get: row => row.from }, { id: 'in', label: 'Paid', kind: 'price', get: row => row.in }, { id: 'to', label: 'Sold', kind: 'day', get: row => row.to }, { id: 'out', label: 'Got', kind: 'price', get: row => row.out },
    { id: 'why', label: 'Why sold', kind: 'text', get: row => WHY[row.why] }, { id: 'gain', label: 'Result', title: 'After costs', kind: 'change', digits: 1, get: row => percent(row.gain) }];
  return <>
    <p className="ms-big">{rupees(100_000)} would have become {rupees(account.end)}</p>
    <p>{market && `In the NIFTY 50 it would be ${rupees(market.end)}. `}{verdict(result)}</p>
    {last.hindsight && <p className="ms-warn">This group was chosen with what is known today, which flatters the result. All NSE shares gives a fairer test.</p>}
    <TimeLine lines={lines} digits={0} label="What Rs 1,00,000 would have become, in this scan and in the NIFTY 50" baseline={100_000} />
    <Facts items={[['Finished trades', `${formatNumber(trades.count, 0)}, ${trades.count ? formatNumber(trades.wins / trades.count * 100, 0) : 0}% won`], ['Average trade', `${move(trades.mean)}, middle ${move(trades.middle)}`], ['NIFTY 50 on the same days', move(result.nifty)], ['Any share, any day', move(result.any)],
      ['A year', `${move(account.yearly)}, NIFTY ${move(market?.yearly)}`], ['Worst fall', `${move(account.fall, 0)}, NIFTY ${move(market?.fall, 0)}`], ['Best and worst trade', `${move(trades.best, 0)}, ${move(trades.worst, 0)}`], ['Money in shares', `${formatNumber(account.invested * 100, 0)}% on average`]]} />
    <p className="ms-source">Tested: {inWords(spec.rule)}. {formatDay(dayText(result.from))} to {formatDay(dayText(result.to))}. {formatNumber(result.looked, 0)} of {formatNumber(last.asked, 0)} shares have prices for this period.</p>
    <h3>Year by year</h3><Table label="Year by year" columns={years} rows={result.years.map(row => ({ ...row, key: String(row.year) }))} file="past-test-years" />
    <h3>What the account bought{account.bought > result.list.length ? ', the newest 500' : ''}</h3><div className="mb-short"><Table label="What the account bought" columns={list} rows={result.list.map((row, at) => ({ ...row, share: row.key, key: 'trade-' + at }))} onPick={row => onPick(row.share)} file="past-test-trades" empty="Nothing was bought." /></div>
    <h3>Read this with care</h3>
    <ul className="mb-limits">
      <li>Shares that left NSE since then are missing, so the past looks better than it was.</li>
      <li>The rule is asked at the close, and the share is bought at the next open. The live scan can also fire during the day.</li>
      {result.locked > 0 && <li>Left out because the share had one price all day, so nobody could count on buying it: {formatNumber(result.locked, 0)}.</li>}
      {result.jumps > 0 && <li>Left out because the price jumped by over 45% in one step, mostly a split or demerger missing from the data: {formatNumber(result.jumps, 0)}.</li>}
      <li>Taxes, dividends and interest on idle money are not counted. Prices are adjusted for later splits and bonuses.</li>
      <li>If you try many settings until one looks good, it probably only fits the past.</li>
    </ul>
  </>;
}

/** Would this scan have made money? */
export function PastTest({ scan, onPick }) {
  const [kept, keep] = useDoc('view', 'past-test', START), state = useData('/past-test', { on: 'past' }), [problem, setProblem] = useState(null);
  const { names, rule } = pastOfRule(scan.rule), running = state.data?.running, last = state.data?.last, set = patch => keep({ ...kept, ...patch });
  const start = event => { event.preventDefault(); setProblem(null); send('/past-test', { ...START, ...kept, rule, name: scan.name, universe: scan.universe, sort: scan.sort, down: scan.down }).then(() => reload('/past-test'), setProblem); };
  const field = (id, text, unit, more = {}) => <label>{text} <span className="mb-inline"><input type="number" className="mb-short-input" step="any" min="0" value={kept[id] ?? ''} onChange={event => set({ [id]: event.target.value })} {...more} />{unit}</span></label>;
  return <Box title="Test on past prices">
    {names.length > 0 && <p className="ms-note">{rule ? `The past of these is not known, so the test leaves them out: ${names.join(', ')}. What is tested: ${inWords(rule)}.` : `This rule can't be tested, because the past of these is not known: ${names.join(', ')}.`}</p>}
    {rule && <form className="mb-form mb-past" onSubmit={start}>
      <div className="mb-row"><span>Period</span><div className="ms-choice" role="group" aria-label="Period of the test">{PERIODS.map(([value, text]) => <button key={text} type="button" aria-pressed={kept.years === value} onClick={() => set({ years: value })}>{text}</button>)}</div></div>
      {field('hold', 'Sell after', 'trading days', { min: 1, max: 250, step: 1, required: true })}
      {field('stop', 'Or sooner, when it falls by', '% (optional)', { max: 90 })}{field('target', 'Or when it rises by', '% (optional)', { max: 1000 })}
      {field('cost', 'Costs of buying and selling together', '%', { max: 10, required: true })}{field('places', 'Shares held at once, at most', 'shares', { min: 1, max: 50, step: 1, required: true })}{field('least', 'Only shares that trade at least', 'Rs crore a day', { max: 1000 })}
      <div className="mb-tools"><button type="submit" disabled={Boolean(running)}>Test it</button>{running && <><span role="status">{formatNumber(running.done, 0)} of {formatNumber(running.total, 0)} shares</span><button type="button" onClick={() => call('DELETE', '/past-test').then(() => reload('/past-test'), setProblem)}>Stop</button></>}</div>
    </form>}
    {problem && <Problem error={problem} />}
    {last?.error && !running && <Problem error={{ message: last.error }} />}
    {last?.result && last.spec.rule === rule && last.spec.universe === scan.universe && !running && <Result last={last} onPick={onPick} />}
  </Box>;
}
