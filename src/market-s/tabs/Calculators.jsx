import React, { useState } from 'react';
import { labStore, useLabStore } from '../../market/features/lab/labStore.js';
import { CASH_PLAN_STORAGE_KEY, changeCashPlanStart, createCashPlan, decodeCashPlan, projectCashPlan } from '../../market/features/portfolio/cashFlowPlan.js';
import { calcGoalSip, calcLumpsum, calcSip, calcStepUpSip, calcSwp, calcXirr, comparePrepayVsInvest } from '../../market/math/index.js';
import { getSafeLocalStorage } from '../../data/safeStorage.js';
import { istDate } from '../refresh/nseClock.js';
import { useMarketS } from '../ui/context.js';
import { formatDay, formatNumber } from '../ui/format.js';
import { Choice } from '../ui/parts.jsx';
import { useWide } from '../ui/useWide.js';

const rs = value => formatNumber(value, 0);
const percent = (value, digits = 1) => `${formatNumber(value, digits)}%`;
const years = months => (months % 12 ? `${Math.floor(months / 12)} years ${months % 12} months` : `${months / 12} years`);
const MONTHLY = ['monthlyContribution', 'Every month, Rs', 500, 200_000, 500];
const TERM = ['termYears', 'Years', 1, 40, 1];
const RETURN = ['nominalAnnualPercent', 'Return a year, %', 0, 30, 0.5];

/** Each calculator: its fields, and the lines it answers with. The first line is the main one. */
const CALCULATORS = {
  sip: { name: 'SIP', part: 'sip', fields: [MONTHLY, TERM, RETURN], timing: 'contributionTiming', run: calcSip,
    lines: out => [['You would have', rs(out.value)], ['Paid in', rs(out.invested)], ['Growth', rs(out.gain)]] },
  stepup: { name: 'Step-up', part: 'sip', fields: [MONTHLY, ['stepUpValue', 'More each year, Rs', 0, 50_000, 500], TERM, RETURN], timing: 'contributionTiming', run: input => calcStepUpSip({ ...input, stepUpType: 'AMOUNT' }),
    lines: out => [['You would have', rs(out.value)], ['Paid in', rs(out.invested)], ['Growth', rs(out.gain)]] },
  goal: { name: 'Goal', part: 'sip', fields: [['targetCorpus', 'Amount you want, Rs', 100_000, 100_000_000, 100_000], TERM, RETURN], timing: 'contributionTiming', run: calcGoalSip,
    lines: out => [['Put in every month', rs(out.requiredMonthly)], ['Paid in', rs(out.invested)], ['Growth', rs(out.gain)]] },
  lumpsum: { name: 'Lump sum', part: 'lumpsum', fields: [['principal', 'Amount, Rs', 10_000, 50_000_000, 10_000], TERM, RETURN, ['inflationAnnualPercent', 'Prices rise a year, %', 0, 15, 0.5]], run: calcLumpsum,
    lines: out => [['You would have', rs(out.value)], ['Growth', rs(out.totalGain)], ['Worth in today’s money', rs(out.realFutureValue)], ['Return after price rises', `${percent(out.realRateOfReturnPercent)} a year`]], note: 'Interest is added every three months.' },
  swp: { name: 'Withdrawal', part: 'swp', fields: [['initialCorpus', 'Amount you have, Rs', 100_000, 100_000_000, 100_000], ['monthlyWithdrawal', 'Take out every month, Rs', 1_000, 1_000_000, 1_000], TERM, RETURN], run: calcSwp,
    lines: out => [out.depletionMonth ? ['Money runs out after', years(out.depletionMonth)] : ['Left at the end', rs(out.finalBalance)], ['Taken out', rs(out.totalWithdrawn)], ['Growth', rs(out.totalInterestEarned)]], note: 'Money is taken out at the start of each month.' },
  loan: { name: 'Loan or invest', part: 'prepay', fields: [['loanPrincipal', 'Loan left, Rs', 100_000, 50_000_000, 100_000], ['loanAnnualPercent', 'Loan interest, %', 0, 20, 0.05], ['loanTermYears', 'Years left', 1, 30, 1], ['monthlySurplus', 'Extra money a month, Rs', 0, 500_000, 1_000], ['investmentAnnualPercent', 'Return if invested, %', 0, 30, 0.5]], run: comparePrepayVsInvest,
    lines: out => [[out.favorableStrategy === 'OPTION_A_PREPAY' ? 'Better: pay the loan early, by' : 'Better: invest the extra money, by', rs(Math.abs(out.netWealthDifference))], ['Loan ends early by', years(out.monthsSaved)], ['Interest not paid', rs(out.interestSaved)]], note: 'After the loan ends early, its monthly payment is invested too. Tax is left out.' },
};
const UPDATE = { sip: 'updateSip', lumpsum: 'updateLumpsum', swp: 'updateSwp', prepay: 'updatePrepay' };
const OPTIONS = [...Object.entries(CALCULATORS).map(([id, item]) => [id, item.name]), ['xirr', 'XIRR'], ['cash', 'Cash plan']];

function Field({ field: [key, label, low, high, step], value, onChange }) {
  return <label className="ms-field"><span>{label}</span>
    <input type="number" inputMode="decimal" min={low} max={high} step="any" value={value} onChange={event => onChange(key, event.target.value)} />
    <input type="range" aria-label={label} min={low} max={high} step={step} value={Math.min(high, Math.max(low, Number(value) || low))} onChange={event => onChange(key, Number(event.target.value))} /></label>;
}

function Answer({ lines, note }) {
  const [[mainName, mainValue], ...rest] = lines;
  return <section className="ms-box"><h2>{mainName}</h2><p className="ms-big"><strong>{mainValue}</strong></p>
    <dl className="ms-facts ms-answer">{rest.map(([name, value]) => <React.Fragment key={name}><dt>{name}</dt><dd className="ms-num">{value}</dd></React.Fragment>)}</dl>
    {note && <p className="ms-note">{note}</p>}</section>;
}

function Calculator({ id }) {
  const { part, fields, timing, run, lines, note } = CALCULATORS[id];
  const input = useLabStore()[part];
  const set = (key, value) => labStore[UPDATE[part]]({ [key]: value });
  const blank = fields.some(([key]) => input[key] === '');
  const out = blank ? { ok: false, message: 'Fill in every box.' } : run(input);
  return <div className="ms-columns">
    <section className="ms-box ms-stack">{fields.map(field => <Field key={field[0]} field={field} value={input[field[0]]} onChange={set} />)}
      {timing && <Choice label="Pay at" value={input[timing]} onChange={value => set(timing, value)} options={[['END_OF_MONTH', 'Pay at month end'], ['BEGINNING_OF_MONTH', 'Pay at month start']]} />}</section>
    {out.ok ? <Answer lines={lines(out)} note={note} /> : <section className="ms-box"><p className="ms-warn" role="alert">{out.message}</p></section>}
  </div>;
}

function Xirr() {
  const { xirr } = useLabStore();
  const flows = xirr.cashFlows;
  const [draft, setDraft] = useState({ date: '', amount: '', way: 'in' });
  const all = [...flows, ...(xirr.terminalDate && Number(xirr.terminalValue) > 0 ? [{ date: xirr.terminalDate, amount: Number(xirr.terminalValue) }] : [])];
  const out = calcXirr(all);
  const add = event => {
    event.preventDefault();
    const size = Number(draft.amount);
    if (!draft.date || !(size > 0)) return;
    labStore.addXirrCashFlow({ date: draft.date, amount: draft.way === 'in' ? -size : size });
    setDraft({ date: '', amount: '', way: draft.way });
  };
  return <div className="ms-columns">
    <section className="ms-box"><h2>Money in and out</h2>
      <table className="ms-table"><tbody>{[...flows].sort((a, b) => a.date.localeCompare(b.date)).map(flow => <tr key={flow.id}><td>{formatDay(flow.date)}</td><td>{flow.amount < 0 ? 'Paid in' : 'Taken out'}</td><td className="ms-num">{rs(Math.abs(flow.amount))}</td>
        <td className="ms-num"><button type="button" className="ms-plain" onClick={() => labStore.removeXirrCashFlow(flow.id)}>Remove</button></td></tr>)}</tbody></table>
      <form className="ms-line" onSubmit={add}><input type="date" aria-label="Date" required value={draft.date} onChange={event => setDraft({ ...draft, date: event.target.value })} />
        <select aria-label="Direction" value={draft.way} onChange={event => setDraft({ ...draft, way: event.target.value })}><option value="in">Paid in</option><option value="out">Taken out</option></select>
        <input className="ms-amount" type="number" min="0" step="any" required aria-label="Amount, Rs" placeholder="Amount" value={draft.amount} onChange={event => setDraft({ ...draft, amount: event.target.value })} />
        <button type="submit">Add</button>{flows.length > 0 && <button type="button" onClick={() => labStore.setXirrCashFlows([])}>Clear all</button>}</form>
      <div className="ms-line"><label>Worth now, Rs <input className="ms-amount" type="number" min="0" step="any" value={xirr.terminalValue} onChange={event => labStore.updateXirr({ terminalValue: event.target.value })} /></label>
        <label>on <input type="date" value={xirr.terminalDate} onChange={event => labStore.updateXirr({ terminalDate: event.target.value })} /></label></div>
    </section>
    {out.ok ? <Answer lines={[['Return a year (XIRR)', percent(out.ratePercent, 2)], ['Paid in', rs(-all.filter(flow => flow.amount < 0).reduce((sum, flow) => sum + flow.amount, 0))], ['Taken out, plus worth now', rs(all.filter(flow => flow.amount > 0).reduce((sum, flow) => sum + flow.amount, 0))]]} note="Starts with example figures. Replace them with yours." />
      : <section className="ms-box"><p className="ms-quiet">{all.length < 2 ? 'Add at least one payment and what it is worth now.' : out.message}</p></section>}
  </div>;
}

function openPlan(month) {
  const storage = getSafeLocalStorage(), raw = storage?.getItem(CASH_PLAN_STORAGE_KEY) ?? null;
  const plan = raw === null ? null : decodeCashPlan(raw);
  return { plan: plan ?? createCashPlan(month), raw, broken: raw !== null && !plan };
}
const monthName = month => new Date(month + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const money = minor => (minor === null ? '–' : rs(minor / 100));

/** Twelve months of income and spending. Kept in this browser as you type. */
function CashPlan() {
  const { now } = useMarketS();
  const [state, setState] = useState(() => openPlan(istDate(now).slice(0, 7)));
  const { plan, broken } = state;
  const out = projectCashPlan(plan);
  const change = next => {
    const storage = getSafeLocalStorage(), raw = JSON.stringify(next);
    let problem = broken ? 'Your earlier plan could not be read, so it was left as it is. This one is not kept.' : '';
    if (!broken) {
      try {
        if ((storage?.getItem(CASH_PLAN_STORAGE_KEY) ?? null) !== state.raw) problem = 'Another tab changed this plan. Reload the page to see it. This version is not kept.';
        else storage.setItem(CASH_PLAN_STORAGE_KEY, raw);
      } catch { problem = 'This browser did not keep the change.'; }
    }
    setState({ ...state, plan: next, raw: problem ? state.raw : raw, problem });
  };
  const set = (month, key, value) => change({ ...plan, entries: { ...plan.entries, [month]: { ...(plan.entries[month] ?? { income: '', expenses: '' }), [key]: value } } });
  const cell = (month, key, row) => <td className="ms-num"><input className="ms-amount" inputMode="decimal" maxLength={16} aria-label={`${month} ${key}`} aria-invalid={row[key].kind === 'invalid'} value={plan.entries[month]?.[key] ?? ''} onChange={event => set(month, key, event.target.value)} /></td>;
  return <section className="ms-box"><h2>Next 12 months, Rs</h2>
    <div className="ms-line"><label>Start <input type="month" min="2000-01" max="2099-12" value={plan.startMonth} onChange={event => change(changeCashPlanStart(plan, event.target.value))} /></label>
      <label>Cash at the start <input className="ms-amount" inputMode="decimal" maxLength={16} value={plan.openingCash} onChange={event => change({ ...plan, openingCash: event.target.value })} /></label></div>
    {(state.problem || broken) && <p className="ms-note ms-warn" role="alert">{state.problem || 'Your earlier plan could not be read. It has not been changed.'}</p>}
    <div className="ms-scroll"><table className="ms-table"><thead><tr><th>Month</th><th className="ms-num">Money in</th><th className="ms-num">Money out</th><th className="ms-num">Cash left</th></tr></thead>
      <tbody>{out.rows.map(row => <tr key={row.month}><td>{monthName(row.month)}</td>{cell(row.month, 'income', row)}{cell(row.month, 'expenses', row)}<td className="ms-num">{money(row.closing)}</td></tr>)}</tbody></table></div>
    <p className="ms-note">{out.firstShortfall ? `Cash runs short in ${monthName(out.firstShortfall)}. ` : ''}Type 0 for none. A blank month stops the running total.</p>
  </section>;
}

export function Calculators({ itemKey }) {
  const { go } = useMarketS();
  const wide = useWide();
  const pick = next => go({ tab: 'portfolio', sub: 'calculators', key: next }, { replace: true });
  const id = OPTIONS.some(([option]) => option === itemKey) ? itemKey : 'sip';
  return <div className="ms-stack">
    {wide ? <Choice label="Calculator" value={id} onChange={pick} options={OPTIONS} />
      : <label className="ms-line">Calculator <select value={id} onChange={event => pick(event.target.value)}>{OPTIONS.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select></label>}
    {id === 'xirr' ? <Xirr /> : id === 'cash' ? <CashPlan /> : <Calculator key={id} id={id} />}
    <p className="ms-source">Estimates from the figures you enter. Not advice.</p>
  </div>;
}
