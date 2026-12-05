import React, { useId, useState } from 'react';
import { getSafeLocalStorage } from '../../../data/safeStorage.js';
import { CASH_PLAN_STORAGE_KEY, changeCashPlanStart, createCashPlan, decodeCashPlan, projectCashPlan } from './cashFlowPlan.js';
import { portfolioMarketDay } from './portfolioValuation.js';

const format = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const monthFormat = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const amount = value => value === null ? '—' : format.format(value / 100);
const labelMonth = month => monthFormat.format(new Date(month + '-01T00:00:00Z'));

function loadPlan() {
  const initial = createCashPlan(portfolioMarketDay().slice(0, 7));
  try {
    const storage = getSafeLocalStorage();
    if (!storage) return { plan: initial, raw: null, warning: 'Browser storage is unavailable.' };
    const raw = storage.getItem(CASH_PLAN_STORAGE_KEY);
    if (raw === null) return { plan: initial, raw, warning: '' };
    const plan = decodeCashPlan(raw);
    return plan ? { plan, raw, warning: '' }
      : { plan: initial, raw, warning: 'The saved plan could not be read. It has not been overwritten.' };
  } catch {
    return { plan: initial, raw: null, warning: 'The saved plan could not be read.' };
  }
}

export function CashFlowPlan() {
  const id = useId();
  const [saved, setSaved] = useState(loadPlan);
  const [plan, setPlan] = useState(saved.plan);
  const [notice, setNotice] = useState('');
  const projection = projectCashPlan(plan);
  const dirty = plan !== saved.plan;

  const update = next => {
    setPlan(next);
    setNotice('');
  };
  const updateMonth = (month, key, value) => {
    const current = plan.entries[month] ?? { income: '', expenses: '' };
    update({ ...plan, entries: { ...plan.entries, [month]: { ...current, [key]: value } } });
  };
  const changeStart = value => {
    const next = changeCashPlanStart(plan, value);
    if (next !== plan) update(next);
  };
  const save = () => {
    if (saved.warning) {
      setNotice('This draft could not be saved. Existing browser data was left unchanged.');
      return;
    }
    try {
      const storage = getSafeLocalStorage();
      if (!storage) throw Error('Storage unavailable');
      if (storage.getItem(CASH_PLAN_STORAGE_KEY) !== saved.raw) {
        setNotice('Another tab changed the saved plan. This draft is still here, but the other version was not overwritten.');
        return;
      }
      const raw = JSON.stringify(plan);
      storage.setItem(CASH_PLAN_STORAGE_KEY, raw);
      if (storage.getItem(CASH_PLAN_STORAGE_KEY) !== raw) throw Error('Write not verified');
      setSaved({ plan, raw, warning: '' });
      setNotice('Plan saved on this browser.');
    } catch {
      setNotice('Could not save this draft. Your entries are still available in this tab.');
    }
  };

  return <section className="portfolio-tab-content cash-plan" aria-labelledby={id + '-heading'}>
    <h3 id={id + '-heading'}>12-month cash-flow plan</h3>
    <p>Enter estimated amounts in INR. This plan stays in this browser and does not read or change your holdings.</p>
    <p>Enter 0 to mean none. A blank amount is unknown and leaves the projected balance blank from that month onward. Moving the start month keeps opening cash and monthly entries attached to their dates.</p>
    <div className="cash-plan__controls">
      <label>Start month <input type="month" min="2000-01" max="2099-12"
        value={plan.startMonth} onChange={e => changeStart(e.target.value)} /></label>
      <label>Opening cash (₹) <input type="text" inputMode="decimal" maxLength={16} value={plan.openingCash}
        aria-invalid={projection.opening.kind === 'invalid'}
        onChange={e => update({ ...plan, openingCash: e.target.value })} /></label>
      <button className="portfolio-btn portfolio-btn-primary" type="button" onClick={save}>Save cash-flow plan</button>
    </div>
    {projection.opening.kind === 'invalid' && <p>Enter an opening amount with up to two decimal places.</p>}
    <p role="status">{notice || saved.warning || (dirty ? 'Unsaved changes. Save before leaving Portfolio.' : '')}</p>
    <p>Months entered: {projection.knownMonths}/12 · Projected closing cash for {labelMonth(projection.rows.at(-1)?.month || plan.startMonth)}: {amount(projection.ending)}
      {projection.firstShortfall && <> · First projected shortfall: {labelMonth(projection.firstShortfall)}</>}</p>
    {projection.firstUnknown && <p>Balance unavailable from {labelMonth(projection.firstUnknown.month)}:
      {' '}{projection.firstUnknown.cause === 'opening' ? 'enter opening cash for this start month.' : 'complete that month’s income and expenses.'}</p>}
    <div className="portfolio-table-container cash-plan__scroll" tabIndex={0} role="region" aria-label="Scrollable cash-flow plan">
      <table className="portfolio-table" aria-label="Monthly cash-flow plan">
        <thead><tr><th scope="col">Month</th><th scope="col">Income (₹)</th><th scope="col">Expenses (₹)</th>
          <th scope="col">Net cash flow</th><th scope="col">Projected closing cash</th></tr></thead>
        <tbody>{projection.rows.map(row => {
          const month = labelMonth(row.month);
          return <tr key={row.month}>
            <th scope="row">{month}</th>
            {['income', 'expenses'].map(key => <td key={key}><input type="text" inputMode="decimal" maxLength={16}
              aria-label={`${month} ${key}`} aria-invalid={row[key].kind === 'invalid'}
              value={plan.entries[row.month]?.[key] ?? ''}
              onChange={e => updateMonth(row.month, key, e.target.value)} />
              {row[key].kind === 'invalid' && <small>Use a non-negative amount with up to two decimals.</small>}</td>)}
            <td>{amount(row.net)}</td><td>{amount(row.closing)}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </section>;
}
