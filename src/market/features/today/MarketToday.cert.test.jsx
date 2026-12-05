// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MarketToday from './MarketToday.jsx';
import { defaultWatchlistStore } from '../equity/watchlistStore.js';
import { portfolioStore } from '../portfolio/portfolioStore.js';
import { buildDemoSamplePortfolioPayload } from '../portfolio/demoSamplePortfolio.js';
import { liveFeedsStore } from '../../services/liveFeedsPreference.js';

function resetStores() {
  localStorage.clear();
  liveFeedsStore.setEnabled(false);
  liveFeedsStore.resetForTest();
  for (const key of defaultWatchlistStore.getState().keys) {
    defaultWatchlistStore.removeKey(key);
  }
  portfolioStore.init();
}

describe('MarketToday Watchlist & Portfolio Certification Suite', () => {
  beforeEach(() => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.open = true;
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.open = false;
      };
    }
    resetStores();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    resetStores();
  });

  it('keeps zero watchlist iframes when Live Feeds is Off and mounts live Plenitude quotes when enabled', async () => {
    expect(defaultWatchlistStore.addKey('HDFCBANK').ok).toBe(true);
    expect(defaultWatchlistStore.addKey('TCS').ok).toBe(true);

    render(<MarketToday data={{ equities: [] }} onNavigate={vi.fn()} />);

    const watchlistSection = screen.getByRole('heading', { name: /Watchlist/i }).closest('section');
    expect(watchlistSection).toBeTruthy();
    expect(within(watchlistSection).getAllByText(/Quote unavailable/i).length).toBe(2);
    expect(watchlistSection.querySelectorAll('iframe').length).toBe(0);

    fireEvent.click(within(watchlistSection).getByRole('button', { name: /Enable Live Feeds/i }));

    await waitFor(() => {
      const frames = Array.from(watchlistSection.querySelectorAll('iframe'));
      const srcs = frames.map((frame) => frame.getAttribute('src') || '');
      expect(srcs.some((src) => src.includes('plenitude.co.in/embed/stock') && src.includes('symbol=HDFCBANK'))).toBe(true);
      expect(srcs.some((src) => src.includes('plenitude.co.in/embed/stock') && src.includes('symbol=TCS'))).toBe(true);
    });
  });

  it('displays stocks, equities, mutual funds, and values in Portfolio without suppressing Demo Sample holdings', () => {
    const payload = buildDemoSamplePortfolioPayload();
    localStorage.setItem(
      'nw7.market-portfolio.v1',
      JSON.stringify({
        version: 1,
        activePortfolioId: payload.portfolio.id,
        portfolios: [payload.portfolio],
      })
    );
    portfolioStore.init();

    render(<MarketToday data={{ equities: [] }} onNavigate={vi.fn()} />);

    expect(screen.queryByText(/Demo ledger selected/i)).toBeNull();
    expect(screen.queryByText(/sample positions are not your holdings/i)).toBeNull();

    const portfolioSection = screen.getByRole('heading', { name: /^Portfolio$/i }).closest('section');
    expect(portfolioSection.textContent).toContain('Demo Sample (Stocks & MF)');
    expect(portfolioSection.textContent).toContain('3 Stocks · 2 Funds');
    expect(portfolioSection.textContent).toContain('Closed: INFY');

    const holdingsList = screen.getByRole('list', { name: /Portfolio holdings/i });
    const listText = holdingsList.textContent || '';
    expect(listText).toContain('HDFCBANK');
    expect(listText).toContain('TCS');
    expect(listText).toContain('RELIANCE');
    expect(listText).toContain('122639');
    expect(listText).toContain('BSE');
    expect(listText).toContain('NSE');
    expect(listText).toContain('MF');
    expect(listText).toContain('₹');
  });

  it('renders custom equity transactions and manual price marks with valuation and P&L', () => {
    const txRes = portfolioStore.addTransaction('default', {
      type: 'BUY',
      instrumentKey: 'NSE:HDFCBANK',
      date: '2026-06-01',
      quantity: 5,
      price: 1600,
      fee: 0,
    });
    expect(txRes.ok).toBe(true);

    const markRes = portfolioStore.setManualPriceMark('default', 'NSE:HDFCBANK', 1750, '2026-12-01');
    expect(markRes.ok).toBe(true);

    render(<MarketToday data={{ equities: [] }} onNavigate={vi.fn()} />);

    const portfolioSection = screen.getByRole('heading', { name: /^Portfolio$/i }).closest('section');
    const text = portfolioSection.textContent || '';
    expect(text).toContain('1 Stock');
    expect(text).toContain('HDFCBANK');
    expect(text).toContain('5 shares');
    expect(text).toContain('₹8,750');
    expect(text).toContain('+₹750');
  });
});
