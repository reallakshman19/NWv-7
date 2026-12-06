// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CashFlowPlan } from './CashFlowPlan.jsx';
import { CASH_PLAN_STORAGE_KEY, createCashPlan } from './cashFlowPlan.js';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('Cash Flow Plan persistence', () => {
  it('saves and reopens the plan without touching the trade ledger', () => {
    localStorage.setItem('newsapp.market-portfolio.v1', 'untouched ledger');
    localStorage.setItem(CASH_PLAN_STORAGE_KEY, JSON.stringify(createCashPlan('2026-12')));
    const first = render(<CashFlowPlan />);
    fill('Opening cash (₹)', '100');
    fill('Dec 2026 income', '50');
    fill('Dec 2026 expenses', '200');
    fireEvent.click(screen.getByRole('button', { name: 'Save cash-flow plan' }));
    expect(screen.getByRole('status').textContent).toMatch(/Plan saved/);
    first.unmount();
    render(<CashFlowPlan />);
    expect(screen.getByLabelText('Dec 2026 expenses').value).toBe('200');
    const row = screen.getByRole('row', { name: /Dec 2026/ });
    expect(within(row).getByText('-₹50.00')).toBeTruthy();
    expect(screen.getByText(/First projected shortfall: Dec 2026/)).toBeTruthy();
    expect(localStorage.getItem('newsapp.market-portfolio.v1')).toBe('untouched ledger');
  });
  it('preserves corrupt or newer saved bytes and leaves the edited draft available', () => {
    localStorage.setItem(CASH_PLAN_STORAGE_KEY, 'malformed before');
    const first = render(<CashFlowPlan />);
    fill('Opening cash (₹)', '100');
    fireEvent.click(screen.getByRole('button', { name: 'Save cash-flow plan' }));
    expect(localStorage.getItem(CASH_PLAN_STORAGE_KEY)).toBe('malformed before');
    expect(screen.getByLabelText('Opening cash (₹)').value).toBe('100');
    first.unmount();

    localStorage.setItem(CASH_PLAN_STORAGE_KEY, JSON.stringify(createCashPlan('2026-12')));
    render(<CashFlowPlan />);
    fill('Opening cash (₹)', '200');
    const external = JSON.stringify({ ...createCashPlan('2026-12'), openingCash: '300' });
    localStorage.setItem(CASH_PLAN_STORAGE_KEY, external);
    fireEvent.click(screen.getByRole('button', { name: 'Save cash-flow plan' }));
    expect(screen.getByRole('status').textContent).toMatch(/Another tab/);
    expect(localStorage.getItem(CASH_PLAN_STORAGE_KEY)).toBe(external);
    expect(screen.getByLabelText('Opening cash (₹)').value).toBe('200');
  });
});
