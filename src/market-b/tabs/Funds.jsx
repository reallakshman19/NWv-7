import React, { useEffect, useMemo, useState } from 'react';
import { dropDoc, freshId, reloadAll, saveDoc, useData, useDoc, useDocs } from '../client.js';
import { useMarketB } from '../context.js';
import { alertAbout, dayBefore, percent, PERIODS } from '../address.js';
import { dayText, formatDay, formatMove, formatNumber, NONE } from '../format.js';
import { pathOfGoal, pathOfNeed, planGoal } from '../goalMath.js';
import { istDate } from '../../market-s/refresh/nseClock.js';
import { AddToList } from '../parts/AddToList.jsx';
import { Compare } from '../parts/Compare.jsx';
import { Box } from '../ui/Box.jsx';
import { ExportButtons } from '../ui/ExportButtons.jsx';
import { plainColumns } from '../exportRows.js';
import { Dialog, Facts, Loaded, Move, Quiet } from '../ui/Parts.jsx';
import { Search } from '../ui/Search.jsx';
import { Table } from '../ui/Table.jsx';
import { TimeLine } from '../ui/TimeLine.jsx';

const NIFTY_FUND = 'FUND|120716';
const rs = value => (value === null || value === undefined ? NONE : 'Rs ' + formatNumber(value, 0));
const FIRST = { group: 'Equity', kind: 'Flexi cap', plan: 'direct', option: 'growth', by: 'year3', off: ['month', 'whole', 'roll3Low', 'swings', 'house', 'since'] };
const FUND_COLUMNS = [
  { id: 'name', label: 'Fund', kind: 'text', get: row => row.name, render: row => <span title={row.full}>{row.name}</span> }, { id: 'house', label: 'House', kind: 'text', get: row => row.house },
  { id: 'nav', label: 'NAV', kind: 'price', get: row => row.nav }, { id: 'change', label: 'Day', kind: 'change', get: row => percent(row.change) }, { id: 'month', label: '1M', kind: 'change', get: row => percent(row.month) },
  { id: 'year', label: '1Y', kind: 'change', get: row => percent(row.year) }, { id: 'year3', label: '3Y a yr', kind: 'change', get: row => percent(row.year3) }, { id: 'year5', label: '5Y a yr', kind: 'change', get: row => percent(row.year5) },
  { id: 'whole', label: 'Since start, a yr', kind: 'change', get: row => percent(row.whole) }, { id: 'roll3', label: 'Rolling 3Y', title: 'The usual 3-year return, a year: the average of every 3-year stretch that ended in the last five years', kind: 'change', get: row => percent(row.roll3) },
  { id: 'roll3Low', label: 'Worst 3Y', title: 'The worst 3-year stretch that ended in the last five years, a year', kind: 'change', get: row => percent(row.roll3Low) }, { id: 'fall', label: 'Worst fall', title: 'From a high to the next low, in the last five years', kind: 'change', digits: 0, get: row => percent(row.fall) },
  { id: 'swings', label: 'Swings', title: 'How much it moves around in a year', kind: 'percent', digits: 0, get: row => percent(row.swings) }, { id: 'since', label: 'NAV since', kind: 'day', get: row => row.first },
];
const RANKS = { year: '1 year', year3: '3 years', year5: '5 years', roll3: 'Rolling 3 years' };

function AllFunds() {
  const { go } = useMarketB(), [kept, keep, ready] = useDoc('view', 'funds', FIRST), kinds = useData('/fund-kinds', { on: 'job' }), goals = useDocs('goal');
  const [text, setText] = useState(''), [choosing, setChoosing] = useState(false), [least, setLeast] = useState({ id: '', value: '' });
  const view = { ...FIRST, ...kept }, set = patch => keep({ ...view, ...patch });
  const state = useData(ready ? '/funds?' + new URLSearchParams({ group: view.group, kind: view.kind ?? '', plan: view.plan, option: view.option, by: view.by }) : null, { on: 'funds job' });
  const mine = new Set(goals.map(goal => goal.key).filter(Boolean));
  const columns = [...FUND_COLUMNS.filter(column => !view.off.includes(column.id)),
    { id: 'rank', label: 'Rank', title: `By ${RANKS[view.by]}, among funds of the same kind`, kind: 'number', get: row => row.rank ?? null, render: row => (row.rank ? `${row.rank}/${state.data?.ranked}` : NONE) }, { id: 'mine', label: 'My goal', kind: 'text', get: row => (mine.has(row.key) ? 'yes' : '') }];
  const group = kinds.data?.kinds.find(item => item.group === view.group), words = text.toLowerCase().split(/\s+/).filter(Boolean), limit = Number(least.value);
  const fits = row => words.every(word => (row.name + ' ' + row.house).toLowerCase().includes(word)) && (!least.id || least.value === '' || !Number.isFinite(limit) || (row[least.id] !== null && percent(row[least.id]) >= limit));
  if (kinds.data && !kinds.data.kinds.length) return <Quiet>The fund list arrives at 05:15, 10:15 and 21:15. To get it now, open Data &gt; Jobs and run &quot;Fund NAVs&quot;.</Quiet>;
  return <>
    <div className="mb-tools mb-bar">
      <label>Group <select value={view.group} onChange={event => set({ group: event.target.value, kind: kinds.data.kinds.find(item => item.group === event.target.value)?.kinds[0]?.kind ?? null })}>{(kinds.data?.kinds ?? [{ group: view.group }]).map(item => <option key={item.group}>{item.group}</option>)}</select></label>
      <label>Kind <select value={view.kind ?? ''} onChange={event => set({ kind: event.target.value })}>{(group?.kinds ?? [{ kind: view.kind }]).map(item => <option key={item.kind} value={item.kind}>{item.kind}</option>)}</select></label>
      {view.group !== 'ETF' && <label>Plan <select value={view.plan} onChange={event => set({ plan: event.target.value })}><option value="direct">Direct</option><option value="regular">Regular</option></select></label>}
      <label>Option <select value={view.option} onChange={event => set({ option: event.target.value })}><option value="growth">Growth</option><option value="payout">Payout</option></select></label>
      <label>Rank by <select value={view.by} onChange={event => set({ by: event.target.value })}>{Object.entries(RANKS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <input type="search" aria-label="Find in this list" placeholder="Find in this list" value={text} onChange={event => setText(event.target.value)} />
    </div>
    <div className="mb-tools"><label>Only funds with <select value={least.id} onChange={event => setLeast({ ...least, id: event.target.value })}><option value="">any figures</option>{FUND_COLUMNS.filter(column => ['year', 'year3', 'year5', 'roll3', 'roll3Low', 'fall'].includes(column.id)).map(column => <option key={column.id} value={column.id}>{column.label}</option>)}</select></label>{least.id && <label>of at least <input type="number" className="mb-short-input" value={least.value} onChange={event => setLeast({ ...least, value: event.target.value })} /> %</label>}</div>
    <Box><Loaded state={state} what="funds">{data => { const rows = data.rows.filter(fits); return <>
      <p className="ms-source">{rows.length} of {data.rows.length} funds, NAV {data.rows[0] ? formatDay(dayText(Math.max(...data.rows.map(row => row.day)))) : ''}.{data.missing > 0 && ` Getting the past of ${data.missing} funds from MFapi, about two a second. This is needed once for each kind.`}</p>
      <Table label="Funds" columns={columns} rows={rows} sort={{ id: view.by, down: true }} onPick={row => go({ tab: 'funds', sub: 'fund', item: String(row.code) })} empty="No fund fits." />
      <div className="mb-tools"><button type="button" onClick={() => setChoosing(true)}>Columns</button><AddToList label="Send to a list" keys={rows.map(row => row.key)} /><ExportButtons name={`funds-${view.kind ?? view.group}`} columns={columns} rows={rows} /></div>
    </>; }}</Loaded></Box>
    {choosing && <Dialog title="Columns" onClose={() => setChoosing(false)}><div className="mb-pick">{FUND_COLUMNS.slice(1).map(column => <label key={column.id}><input type="checkbox" checked={!view.off.includes(column.id)} onChange={event => set({ off: event.target.checked ? view.off.filter(id => id !== column.id) : [...view.off, column.id] })} />{column.label}</label>)}</div></Dialog>}
  </>;
}

const NO_NOTE = { text: '' };
function Fund({ item }) {
  const { go, now } = useMarketB(), code = /^\d+$/.test(item ?? '') ? item : '120716', [years, setYears] = useState(0), [stretch, setStretch] = useState(3);
  const state = useData('/fund?code=' + code, { on: 'funds' }), data = state.data?.code === Number(code) ? state.data : null, open = key => go({ tab: 'funds', sub: 'fund', item: key.replace('FUND|', '') });
  const [note, saveNote, noteReady] = useDoc('note', 'fund-' + code, NO_NOTE);
  const navs = data?.rows, stretches = data?.rolling;
  const line = useMemo(() => { const from = dayBefore(years, now); return [{ id: 'nav', name: 'NAV', colour: 1, points: (navs ?? []).filter(row => row.day >= from).map(row => ({ time: dayText(row.day), value: row.c })) }]; }, [navs, years]); // eslint-disable-line react-hooks/exhaustive-deps
  const rolled = useMemo(() => [{ id: 'roll', name: `Return a year over ${stretch} years, ending then`, colour: 1, points: (stretches?.[stretch] ?? []).map(row => ({ time: dayText(row.day), value: row.value * 100 })) }], [stretches, stretch]);
  const compare = () => { const start = { keys: [...new Set([data.key, NIFTY_FUND])], years: 5 }; saveDoc('view', 'funds-compare', start).then(() => go({ tab: 'funds', sub: 'compare' }), () => {}); };
  return <>
    <div className="mb-tools mb-bar"><Search only="funds" label="Find a fund" placeholder="Find a fund" onPick={found => open(found.key)} />
      {data && <><AddToList keys={[data.key]} /><button type="button" onClick={compare}>Compare with a NIFTY 50 fund</button><button type="button" onClick={() => go(alertAbout({ scope: 'symbol', target: data.key, rule: 'CHANGE < -2', repeat: 'daily', name: `${data.about.short} falls more than 2% in a day` }))}>Alert</button><button type="button" onClick={() => go({ tab: 'funds', sub: 'sip', item: data.key })}>Plan a SIP</button></>}</div>
    <Loaded state={{ ...state, data }} what="the fund">{fund => { const { about, figures: f, middle } = fund, against = [['1 month', f.month, null], ['3 months', f.month3, null], ['1 year', f.year, middle.year], ['3 years, a year', f.year3, middle.year3], ['5 years, a year', f.year5, middle.year5], ['10 years, a year', fund.since.year10, null], ['Rolling 3 years, a year', f.roll3, middle.roll3], ['Worst fall, 5 years', f.fall, middle.fall]]; return <>
      <Box title={about.short}>
        <p className="ms-source">{[about.house, about.group, about.kind, about.plan, about.option].filter(Boolean).join(', ')}</p>
        <Facts items={[['NAV, ' + formatDay(dayText(about.day)), <span key="nav">{formatNumber(about.nav, 2)} <Move value={f.pc ? (about.nav / f.pc - 1) * 100 : null} /></span>], ['Rank in its kind, 3 years', fund.rank ? `${fund.rank} of ${fund.ranked}` : fund.waiting ? 'Getting the others' : 'Too young'], ['A year since ' + formatDay(dayText(f.first)), <Move key="whole" value={percent(f.whole)} />], ['Worst fall, 5 years', <Move key="fall" value={percent(f.fall)} digits={0} />], ['Swings in a year', f.swings === null ? NONE : formatNumber(f.swings * 100, 0) + '%']]} />
      </Box>
      <div className="mb-halves">
        <Box title="NAV"><div className="mb-tools"><div className="ms-choice" role="group" aria-label="Period">{PERIODS.map(([value, text]) => <button key={text} type="button" aria-pressed={years === value} onClick={() => setYears(value)}>{text}</button>)}</div></div>{line[0].points.length > 1 ? <TimeLine tall lines={line} label="NAV" /> : <Quiet>No NAV in this period.</Quiet>}</Box>
        <Box title="Rolling returns"><div className="mb-tools"><div className="ms-choice" role="group" aria-label="Length">{[1, 3, 5].map(value => <button key={value} type="button" aria-pressed={stretch === value} onClick={() => setStretch(value)}>{value} {value > 1 ? 'years' : 'year'}</button>)}</div></div>{rolled[0].points.length > 1 ? <TimeLine tall lines={rolled} digits={1} label="Rolling returns" baseline={0} /> : <Quiet>The fund is too young for this.</Quiet>}</Box>
      </div>
      <div className="mb-halves">
        <Box title="Returns against its kind"><table className="mb-table"><thead><tr><th>Period</th><th>This fund</th><th>Middle fund</th></tr></thead><tbody>
          {against.map(([name, own, other]) => <tr key={name}><th scope="row">{name}</th><td><Move value={percent(own)} digits={1} /></td><td><Move value={percent(other)} digits={1} /></td></tr>)}
        </tbody></table><div className="mb-tools"><ExportButtons name={`fund-${code}-returns`} columns={plainColumns(['Period', 'This fund, %', 'Middle fund, %'])} rows={against.map(([name, own, other]) => [name, percent(own), percent(other)])} /></div></Box>
        <Box title="Year by year"><Years years={fund.years} /></Box>
      </div>
      <div className="mb-halves">
        <Box title="Deepest falls"><table className="mb-table"><thead><tr><th>Fall</th><th>From</th><th>To</th><th>Made good</th></tr></thead><tbody>{fund.falls.map(row => <tr key={row.from}><th scope="row"><Move value={row.fall * 100} digits={0} /></th><td>{formatDay(dayText(row.from))}</td><td>{formatDay(dayText(row.to))}</td><td>{row.back ? formatDay(dayText(row.back)) : 'Not yet'}</td></tr>)}</tbody></table><div className="mb-tools"><ExportButtons name={`fund-${code}-falls`} columns={plainColumns(['Fall, %', 'From', 'To', 'Made good'])} rows={fund.falls.map(row => [row.fall * 100, dayText(row.from), dayText(row.to), row.back ? dayText(row.back) : null])} /></div></Box>
        <Box title="My note"><textarea key={noteReady ? 'kept' : 'new'} aria-label="My note" rows={5} maxLength={20_000} defaultValue={note.text} placeholder="Why I hold it, and what would change my mind" onBlur={event => { if (event.target.value !== note.text) saveNote({ text: event.target.value }); }} />
          {fund.others.length > 0 && <><h3>Other ways to hold it</h3><ul className="mb-list">{fund.others.map(other => <li key={other.code}><button type="button" onClick={() => open(String(other.code))}><span className="ms-clip">{other.name}</span></button></li>)}</ul></>}</Box>
      </div>
    </>; }}</Loaded>
  </>;
}
function Years({ years }) {
  const most = Math.max(0.01, ...years.map(row => Math.abs(row.value)));
  return <><table className="mb-table mb-years"><tbody>{[...years].reverse().map(row => <tr key={row.year}><th scope="row">{row.year}{!row.whole && <small> part</small>}</th><td><i data-dir={row.value < 0 ? 'down' : 'up'} style={{ width: `${Math.abs(row.value) / most * 48}%`, ...(row.value < 0 ? { right: '50%' } : { left: '50%' }) }} /></td><td><Move value={row.value * 100} digits={1} /></td></tr>)}</tbody></table><div className="mb-tools"><ExportButtons name="fund-years" columns={plainColumns(['Year', 'Return, %', 'Whole year'])} rows={years.map(row => [row.year, row.value * 100, row.whole ? 'yes' : 'no'])} /></div></>;
}

const COMPARE_START = { keys: [NIFTY_FUND], years: 5 }, COMPARE_COLUMNS = [{ rule: 'PRICE', label: 'NAV' }, { rule: 'CHANGE' }, { rule: 'YEAR' }, { rule: 'YEAR3' }, { rule: 'YEAR5' }];
const FundCompare = () => <Compare id="funds-compare" start={COMPARE_START} most={6} only="funds" columns={COMPARE_COLUMNS} placeholder="Fund, house or kind" />;

const NEW_GOAL = { name: '', target: 2_500_000, until: '', saved: 0, monthly: 10_000, stepUp: 5, rate: 11, inflation: 6, key: null, fund: null };
const FIELDS = [['target', 'Amount I need, in today\'s money, Rs', 0], ['saved', 'Saved for it so far, Rs', 0], ['monthly', 'Every month, Rs', 0], ['stepUp', 'More every year, %', 0], ['rate', 'Return I expect a year, %', -20], ['inflation', 'Prices rise a year, %', 0]];
function GoalForm({ start, onClose }) {
  const [goal, setGoal] = useState(start), set = patch => setGoal({ ...goal, ...patch });
  const wrong = !goal.name.trim() || !goal.until || FIELDS.some(([id, , least]) => goal[id] === '' || !(Number(goal[id]) >= least));
  const keep = event => { event.preventDefault(); const { id, savedAt: _, ...rest } = goal; saveDoc('goal', id ?? freshId('goal'), { ...rest, ...Object.fromEntries(FIELDS.map(([name]) => [name, Number(goal[name])])) }).then(() => { reloadAll('/docs/goal'); onClose(); }, () => {}); };
  return <Dialog title={goal.id ? 'Change the goal' : 'New goal'} wide onClose={onClose}><form className="mb-form mb-form-wide" onSubmit={keep}>
    <label>Goal <input type="text" autoFocus value={goal.name} maxLength={60} placeholder="House, school, retirement" onChange={event => set({ name: event.target.value })} /></label>
    <label>Needed by <input type="date" value={goal.until} onChange={event => set({ until: event.target.value })} /></label>
    {FIELDS.map(([id, label]) => <label key={id}>{label} <input type="number" step="any" value={goal[id]} onChange={event => set({ [id]: event.target.value })} /></label>)}
    <div className="mb-row"><span>Fund, if you like</span>{goal.key ? <span className="mb-tools"><strong>{goal.fund}</strong><button type="button" onClick={() => set({ key: null, fund: null })}>Without it</button></span> : <Search only="funds" label="Fund for this goal" placeholder="Find a fund" onPick={found => set({ key: found.key, fund: found.symbol })} />}</div>
    <button type="submit" disabled={wrong}>Keep the goal</button>
  </form></Dialog>;
}
function SipPlan({ item }) {
  const { now } = useMarketB(), goals = useDocs('goal'), today = istDate(now), [editing, setEditing] = useState(null), [chosen, setChosen] = useState(null);
  const linked = useData(item?.startsWith('FUND|') ? '/fund?code=' + item.slice(5) : null).data;
  const later = `${Number(today.slice(0, 4)) + 10}${today.slice(4)}`.replace('-02-29', '-02-28');
  useEffect(() => { if (linked) setEditing(held => held ?? { ...NEW_GOAL, until: later, key: linked.key, fund: linked.about.short }); }, [linked]); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  const rows = goals.map(goal => ({ ...goal, key: goal.id, link: goal.key, plan: planGoal(goal, today) })), shown = goals.find(goal => goal.id === chosen) ?? goals[0];
  const lines = useMemo(() => (shown ? [{ id: 'plan', name: 'Your plan', colour: 1, points: pathOfGoal(shown, today) }, { id: 'need', name: 'Needed', colour: 2, points: pathOfNeed(shown, today) }] : []), [shown, today]);
  const columns = [
    { id: 'name', label: 'Goal', kind: 'text', get: row => row.name }, { id: 'until', label: 'By', kind: 'text', get: row => row.until, render: row => formatDay(row.until) }, { id: 'target', label: 'Needed then, Rs', title: 'Today\'s amount, raised by the price rise you expect', kind: 'count', get: row => row.plan.needed }, { id: 'monthly', label: 'A month, Rs', kind: 'number', digits: 0, get: row => row.monthly },
    { id: 'have', label: 'You would have, Rs', kind: 'count', get: row => row.plan.have }, { id: 'share', label: 'On track?', kind: 'percent', digits: 0, get: row => row.plan.share * 100, render: row => (row.plan.gap >= 0 ? 'Yes' : `Short by ${formatNumber((1 - row.plan.share) * 100, 0)}%`) },
    { id: 'enough', label: 'Enough a month, Rs', title: 'What to start with now to reach it', kind: 'number', digits: 0, get: row => row.plan.enough }, { id: 'fund', label: 'Fund', kind: 'text', get: row => row.fund ?? '' },
    { id: 'tools', label: '', plain: true, get: () => null, render: row => <span className="mb-tools"><button type="button" onClick={event => { event.stopPropagation(); setEditing(goals.find(goal => goal.id === row.key)); }}>Change</button><button type="button" onClick={event => { event.stopPropagation(); dropDoc('goal', row.key).then(() => reloadAll('/docs/goal'), () => {}); }}>Delete</button></span> },
  ];
  return <>
    <Box title="Goals"><div className="mb-tools"><button type="button" onClick={() => setEditing({ ...NEW_GOAL, until: later })}>+ New goal</button></div>
      <Table label="Goals" columns={columns} rows={rows} onPick={row => setChosen(row.key)} picked={shown?.id} empty="No goals yet. Add one to see how much to put in each month." />
      {rows.length > 0 && <div className="mb-tools"><ExportButtons name="goals" columns={columns} rows={rows} /></div>}</Box>
    {shown && <Box title={shown.name}><TimeLine lines={lines} digits={0} label={`${shown.name}: your plan against what is needed`} />
      <p className="ms-note">{rs(planGoal(shown, today).have)} against {rs(planGoal(shown, today).needed)}. This uses the {formatMove(shown.rate, 1)} a year you expect. Real years go up and down, so look at it again once a year.</p></Box>}
    {editing && <GoalForm start={editing} onClose={() => setEditing(null)} />}
  </>;
}
const VIEWS = { all: AllFunds, fund: Fund, compare: FundCompare, sip: SipPlan };
export default function Funds({ sub, item }) { const View = VIEWS[sub] ?? AllFunds; return <View item={item} />; }
