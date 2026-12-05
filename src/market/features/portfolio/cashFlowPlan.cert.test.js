import { describe, expect, it } from 'vitest';
import { cashPlanMonths, changeCashPlanStart, createCashPlan, decodeCashPlan, parseCashAmount, projectCashPlan } from './cashFlowPlan.js';

describe('Local INR cash-flow planner', () => {
  it('rolls across years without filling in missing months', () => {
    const months = cashPlanMonths('2026-12');
    expect(months).toHaveLength(12);
    expect(months[1]).toBe('2027-01');
    expect(months.at(-1)).toBe('2027-11');
    expect(cashPlanMonths('2026-13')).toEqual([]);
    expect(projectCashPlan(createCashPlan('2026-12')).ending).toBeNull();
  });
  it('supports explicit zero and signed opening cash, and rejects impossible values', () => {
    expect(parseCashAmount('')).toEqual({ kind: 'blank' });
    expect(parseCashAmount('0.00')).toEqual({ kind: 'amount', minor: 0 });
    expect(parseCashAmount('-12.34', true)).toEqual({ kind: 'amount', minor: -1234 });
    for (const input of ['-0.01', '5e3', 'Infinity', '0.123', '90000000001.00']) {
      expect(parseCashAmount(input)).toEqual({ kind: 'invalid' });
    }
  });
  it('does exact paise arithmetic, flags the first shortfall, and does not carry over a blank', () => {
    const plan = { ...createCashPlan('2026-12'), openingCash: '0.10', entries: {
      '2026-12': { income: '0.20', expenses: '0.40' },
      '2027-01': { income: '0.10', expenses: '0' },
      '2027-03': { income: '1', expenses: '0' },
    } };
    const result = projectCashPlan(plan);
    expect(result.rows[0]).toMatchObject({ net: -20, closing: -10 });
    expect(result.rows[1].closing).toBe(0);
    expect(result.rows[3]).toMatchObject({ net: 100, closing: null });
    expect(result).toMatchObject({ firstShortfall: '2026-12', knownMonths: 3, ending: null });
    expect(projectCashPlan({ ...plan, openingCash: '' }).rows[0].closing).toBeNull();
  });
  it('calculates a complete 12-month projection only when the full series is known', () => {
    const plan = { ...createCashPlan('2026-12'), openingCash: '100.00',
      entries: Object.fromEntries(cashPlanMonths('2026-12').map(month => [month, { income: '10.01', expenses: '5.00' }])) };
    expect(projectCashPlan(plan)).toMatchObject({ ending: 16012, knownMonths: 12, firstShortfall: null });
  });
  it('retains assumptions by date when the start moves and decodes saved drafts structurally', () => {
    const initial = { ...createCashPlan('2026-12'), entries: { '2026-12': { income: 'pending', expenses: '0' } } };
    const moved = changeCashPlanStart(initial, '2027-02');
    expect(projectCashPlan(moved).knownMonths).toBe(0);
    expect(decodeCashPlan(JSON.stringify(moved))).toEqual(moved);
    expect(changeCashPlanStart(moved, '2026-12')).toEqual(initial);
    expect(decodeCashPlan('{"version":1}')).toBeNull();
    expect(decodeCashPlan(JSON.stringify({ ...initial, entries: { constructor: { income: '1', expenses: '0' } } }))).toBeNull();
  });
  it('keeps each opening amount on its actual date across save and reopen', () => {
    const december = { ...createCashPlan('2026-12'), openingCash: '100',
      entries: { '2027-01': { income: '5', expenses: '0' } } };
    const january = changeCashPlanStart(december, '2027-01');
    expect(january.openingCash).toBe('');
    expect(projectCashPlan(january)).toMatchObject({ firstUnknown: { month: '2027-01', cause: 'opening' }, ending: null });
    const reopened = decodeCashPlan(JSON.stringify({ ...january, openingCash: '0' }));
    expect(projectCashPlan(reopened).rows[0].closing).toBe(500);
    expect(projectCashPlan(reopened).firstUnknown).toEqual({ month: '2027-02', cause: 'month' });
    const back = changeCashPlanStart(reopened, '2026-12');
    expect(back.openingCash).toBe('100');
    expect(changeCashPlanStart(back, '2027-01').openingCash).toBe('0');
    expect(decodeCashPlan(JSON.stringify({ ...january, openingByMonth: { bogus: '500' } }))).toBeNull();
  });
});
