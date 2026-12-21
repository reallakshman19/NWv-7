// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  PortfolioPanel,
  portfolioStore,
  createDefaultPortfolioState,
  validateTransactionInputs,
  replayPortfolio,
  buildDemoSamplePortfolioPayload,
  summarizePortfolioByAssetClass,
  DEMO_PORTFOLIO_NAME,
} from './index.js';
import { describePortfolioValuation, portfolioMarketDay } from './portfolioValuation.js';
import { buildPortfolioCashFlows } from './portfolioCashFlows.js';
import { computePortfolioXirr } from './portfolioXirrAdapter.js';
import { parseInstrumentKey, parsePortfolioInstrumentKey } from '../../contracts/instrumentIdentity.js';
import { fundStore } from '../funds/fundStore.js';

describe('Portfolio Demo Sample — Stocks & Mutual Funds Validation', () => {
  beforeEach(() => {
    window.localStorage.clear();
    portfolioStore.state = createDefaultPortfolioState();
    portfolioStore.updateSnapshot();
    fundStore.init();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('never replaces a personal ledger whose name matches the demo', () => {
    const real = portfolioStore.createPortfolio(DEMO_PORTFOLIO_NAME);
    expect(real.ok).toBe(true);
    expect(portfolioStore.addTransaction(real.portfolioId, {
      type: 'BUY', instrumentKey: 'NSE:INFY', date: '2026-01-01', quantity: 1, price: 1000,
    }).ok).toBe(true);
    const before = portfolioStore.getSnapshot().portfolios.find(p => p.id === real.portfolioId);
    render(<PortfolioPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Demo Portfolio' }));
    const opened = portfolioStore.getSnapshot();
    expect(opened.activePortfolioId).not.toBe(real.portfolioId);
    expect(opened.portfolios.find(p => p.id === real.portfolioId)).toEqual(before);
    expect(screen.getByText('Demo portfolio: sample transactions and synthetic marks, not market quotes.')).toBeTruthy();
    const demo = opened.portfolios.find(p => p.id === opened.activePortfolioId);
    fireEvent.click(screen.getByRole('button', { name: 'Open Demo Portfolio' }));
    expect(portfolioStore.getSnapshot().portfolios.find(p => p.id === demo.id)).toEqual(demo);
  });

  it('validates equity vs mutual fund keys and fractional units strictly by asset type', () => {
    // Base equity identity contract stays NSE/BSE only
    expect(parseInstrumentKey('FUND:122639')).toBeNull();
    expect(parsePortfolioInstrumentKey('FUND:122639')).toEqual({
      key: 'FUND:122639',
      exchange: 'FUND',
      symbol: '122639',
      type: 'FUND',
    });
    expect(parsePortfolioInstrumentKey('AMFI:125497')).toEqual({
      key: 'FUND:125497',
      exchange: 'FUND',
      symbol: '125497',
      type: 'FUND',
    });

    // Equities still forbid fractional share quantities (WP04-S09)
    expect(
      validateTransactionInputs({
        type: 'BUY',
        instrumentKey: 'NSE:INFY',
        date: '2026-06-01',
        quantity: 1.5,
        price: 1500,
      }).ok
    ).toBe(false);

    // Mutual funds permit fractional SIP units up to 4 decimals
    const mfValid = validateTransactionInputs({
      type: 'BUY',
      exchange: 'FUND',
      symbol: '122639',
      date: '2026-06-01',
      quantity: 145.6725,
      price: 82.451,
      fee: 0,
    });
    expect(mfValid.ok).toBe(true);
    expect(mfValid.sanitized.instrumentKey).toBe('FUND:122639');
    expect(mfValid.sanitized.quantity).toBe(145.6725);

    // Reject > 4 decimals or invalid scheme code
    expect(
      validateTransactionInputs({
        type: 'BUY',
        instrumentKey: 'FUND:122639',
        date: '2026-06-01',
        quantity: 10.12345,
        price: 80,
      }).ok
    ).toBe(false);
    expect(
      validateTransactionInputs({
        type: 'BUY',
        exchange: 'FUND',
        symbol: 'NOTACODE',
        date: '2026-06-01',
        quantity: 10,
        price: 80,
      }).ok
    ).toBe(false);
  });

  it('computes FIFO basis, realized P&L, fractional liquidation, XIRR, and CSV round-trip on the Demo Sample', () => {
    const asOfDay = portfolioMarketDay();
    const payload = buildDemoSamplePortfolioPayload(asOfDay);

    const importRes = portfolioStore.importJson(JSON.stringify(payload), 'NEW_PORTFOLIO');
    expect(importRes).toEqual({ ok: true, importedCount: 1 });

    const snap = portfolioStore.getSnapshot();
    const demo = snap.portfolios.find((p) => p.name === DEMO_PORTFOLIO_NAME);
    expect(demo).toBeTruthy();

    const val = describePortfolioValuation(demo.transactions, demo.manualPriceMarks, asOfDay);
    expect(val.validity).toBe('VALID');
    expect(val.status).toBe('DATED');
    expect(val.valuationStatus).toBe('COMPLETE');
    expect(val.activeHoldingsCount).toBe(5);
    expect(val.totalHoldingsCount).toBe(6);

    // Verify exact asset class totals sum cleanly to total portfolio valuation
    const breakdown = summarizePortfolioByAssetClass(val.positions);
    expect(breakdown.stocks.activeCount).toBe(3);
    expect(breakdown.stocks.closedCount).toBe(1);
    expect(breakdown.funds.activeCount).toBe(2);
    expect(breakdown.funds.closedCount).toBe(0);
    expect(Math.round((breakdown.stocks.costBasis + breakdown.funds.costBasis) * 100) / 100).toBe(
      val.totalRemainingCostBasis
    );
    expect(Math.round((breakdown.stocks.currentValue + breakdown.funds.currentValue) * 100) / 100).toBe(
      val.totalCurrentValue
    );

    // Check individual positions: NSE:RELIANCE = 15 shares left, FUND:122639 = 225.0000 units left
    const rel = val.positions.find((p) => p.instrumentKey === 'NSE:RELIANCE');
    expect(rel.currentQty).toBe(15);
    // The five sold shares consume half of the 12,425 INR first lot.
    // The 13,225 INR second lot remains intact, and net sale proceeds are 7,080 INR.
    expect(rel.averageCost).toBe(1295.8333);
    expect(rel.realizedPnL).toBe(867.5);
    expect(rel.currentValue).toBe(20775);

    const ppfcf = val.positions.find((p) => p.instrumentKey === 'FUND:122639');
    expect(ppfcf.assetType).toBe('FUND');
    expect(ppfcf.currentQty).toBe(225);
    expect(ppfcf.currentValue).toBe(19219.5);

    const infy = val.positions.find((p) => p.instrumentKey === 'NSE:INFY');
    expect(infy.currentQty).toBe(0);
    expect(infy.realizedPnL).toBe(1555);

    // Cash flows & XIRR converge on mixed stocks + mutual funds portfolio
    const cf = buildPortfolioCashFlows(demo.transactions, val.usableMarks);
    expect(cf.ok).toBe(true);
    const xirr = computePortfolioXirr(cf.cashFlows);
    expect(xirr.ok).toBe(true);
    expect(Number.isFinite(xirr.annualizedPercent)).toBe(true);
    expect(xirr.annualizedPercent).toBeGreaterThan(0);

    // Exact full MF redemption leaves 0 residual; oversell fails closed
    const fullRedeem = replayPortfolio([
      { id: 'f1', type: 'BUY', instrumentKey: 'FUND:122639', date: '2026-01-01', quantity: 145.672, price: 80, fee: 0 },
      { id: 'f2', type: 'SELL', instrumentKey: 'FUND:122639', date: '2026-06-01', quantity: 145.672, price: 85, fee: 0 },
    ]);
    expect(fullRedeem.valuationStatus).toBe('LIQUIDATED');
    expect(fullRedeem.positions[0].currentQty).toBe(0);

    const mfOversell = replayPortfolio([
      { id: 'f1', type: 'BUY', instrumentKey: 'FUND:122639', date: '2026-01-01', quantity: 10.25, price: 80, fee: 0 },
      { id: 'f2', type: 'SELL', instrumentKey: 'FUND:122639', date: '2026-06-01', quantity: 10.5, price: 85, fee: 0 },
    ]);
    expect(mfOversell.hasInvalidLedger).toBe(true);
    expect(mfOversell.positions[0].oversellDeficit).toBe(0.25);

    // CSV export & import round-trip retains both stocks and fractional mutual fund units
    const csv = portfolioStore.exportCsv(demo.id);
    expect(csv).toContain('FUND,122639');
    expect(csv).toContain('145.672');
    const targetPortfolio = portfolioStore.createPortfolio('CSV Roundtrip Copy');
    expect(targetPortfolio.ok).toBe(true);
    const csvImport = portfolioStore.importCsv(targetPortfolio.portfolioId, csv, 'REPLACE');
    expect(csvImport).toEqual({ ok: true, importedCount: 11 });
    const reimported = portfolioStore.getSnapshot().portfolios.find((p) => p.id === targetPortfolio.portfolioId);
    expect(reimported.transactions.find((t) => t.instrumentKey === 'FUND:122639' && t.type === 'BUY')?.quantity).toBe(145.672);
  });

  it('loads the Demo Sample from PortfolioPanel, filters Stocks vs Mutual Funds, adds fractional MF trade, and rejects unqualified NAV marks', async () => {
    const today = portfolioMarketDay();
    const ddMmYyyy = today.split('-').reverse().join('-');
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes('/mf/122639')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'SUCCESS',
            meta: { scheme_code: 122639, scheme_name: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth' },
            data: [{ date: ddMmYyyy, nav: '91.2500' }],
          }),
        };
      }
      if (String(url).includes('/mf/125497')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'SUCCESS',
            meta: { scheme_code: 125497, scheme_name: 'HDFC Mid-Cap Opportunities Fund - Direct Plan - Growth' },
            data: [{ date: ddMmYyyy, nav: '204.5000' }],
          }),
        };
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<PortfolioPanel />);

    // Click Load Demo Sample from empty state
    fireEvent.click(screen.getByRole('button', { name: 'Load Demo Sample (Stocks & MF)' }));

    // Verify both Stocks and Mutual Funds load into holdings and breakdown strip
    const breakdown = screen.getByLabelText('Asset class breakdown');
    expect(within(breakdown).getByText('Stocks (NSE / BSE)')).toBeTruthy();
    expect(within(breakdown).getByText('Mutual Funds (AMFI)')).toBeTruthy();
    expect(screen.getByText('NSE:RELIANCE')).toBeTruthy();
    expect(screen.getByText('FUND:122639')).toBeTruthy();
    expect(screen.getByText('FUND:125497')).toBeTruthy();

    // Filter Mutual Funds vs Stocks
    const filterGroup = screen.getByRole('group', { name: 'Filter holdings by asset type' });
    fireEvent.click(within(filterGroup).getByRole('button', { name: /^Mutual Funds/ }));
    expect(screen.getByText('FUND:122639')).toBeTruthy();
    expect(screen.queryByText('NSE:RELIANCE')).toBeNull();

    fireEvent.click(within(filterGroup).getByRole('button', { name: /^Stocks/ }));
    expect(screen.getByText('NSE:RELIANCE')).toBeTruthy();
    expect(screen.queryByText('FUND:122639')).toBeNull();

    fireEvent.click(within(filterGroup).getByRole('button', { name: /^All/ }));

    // Add a new fractional Mutual Fund SIP lot via TransactionModal
    fireEvent.click(screen.getByRole('button', { name: '+ Add Transaction' }));
    const txDialog = screen.getByRole('dialog', { name: 'Record Transaction' });
    fireEvent.change(within(txDialog).getByLabelText('Exchange'), { target: { value: 'FUND' } });
    fireEvent.change(within(txDialog).getByLabelText(/AMFI Scheme Code/i), { target: { value: '122639' } });
    fireEvent.change(within(txDialog).getByLabelText(/Units/i), { target: { value: '10.25' } });
    fireEvent.change(within(txDialog).getByLabelText(/Price/i), { target: { value: '88.50' } });
    fireEvent.click(within(txDialog).getByRole('button', { name: 'Save Transaction' }));

    // Verify 225 + 10.25 = 235.25 units updated on FUND:122639
    const fundRow = screen.getByText('FUND:122639').closest('tr');
    expect(within(fundRow).getByText('235.25')).toBeTruthy();

    // Existing mocked NAVs have no authentic receipt. Verify they cannot update the ledger.
    fireEvent.click(screen.getByRole('button', { name: 'Review MF NAVs' }));
    await waitFor(() => {
      expect(screen.getByRole('heading',{name:'Review reported NAV marks'})).toBeTruthy();
    });
    expect(screen.getByRole('button',{name:'Apply eligible dated NAV marks'}).disabled).toBe(true);
    expect(within(fundRow).queryByText('₹91.25')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Cancel preview'}));
  });
});
