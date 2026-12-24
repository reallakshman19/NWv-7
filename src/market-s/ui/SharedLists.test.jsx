// @vitest-environment jsdom
/** Shared lists on Quick Market info: named first, added on request, and never in place of what is there. */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LISTS = { shared: { value: { at: 1, stocks: [{ name: 'Large', items: ['TCS', 'INFY'] }], funds: [{ name: 'Compare', items: ['122639', '120716'] }] } }, 'fund:122639': { value: { name: 'Sample Flexi Cap Fund - Direct Plan - Growth' } } };
const items = vi.hoisted(() => ({ current: {} }));
vi.mock('../refresh/marketSEngine.js', () => ({ useMarketItems: () => id => items.current[id] ?? {} }));
import { defaultWatchlistStore } from '../../market/features/equity/watchlistStore.js';
import { fundStore } from '../../market/features/funds/fundStore.js';
import { SharedFunds, SharedStocks } from './SharedLists.jsx';

beforeEach(() => { items.current = LISTS; for (const key of [...defaultWatchlistStore.getState().keys]) defaultWatchlistStore.removeKey(key); });
afterEach(cleanup);

describe('shared lists', () => {
  it('names every stock, adds what is missing and keeps what is there', async () => {
    defaultWatchlistStore.addKey('NSE:SBIN'); defaultWatchlistStore.addKey('NSE:INFY');
    render(<SharedStocks />);
    expect(screen.getByText('Tata Consultancy Services, Infosys')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 to mine' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Added 1.'));
    expect(defaultWatchlistStore.getState().keys).toEqual(['NSE:SBIN', 'NSE:INFY', 'NSE:TCS']);
    expect(screen.getByText('All in your list')).toBeTruthy();
  });
  it('says what did not fit', async () => {
    for (const symbol of ['AA', 'BB', 'CC', 'DD', 'EE', 'FF', 'GG', 'HH', 'II', 'JJ', 'KK']) defaultWatchlistStore.addKey('NSE:' + symbol);
    render(<SharedStocks />);
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 to mine' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Added 1. Your list holds 12 stocks, so 1 did not fit.'));
    expect(screen.getByRole('button', { name: 'Your list is full' }).disabled).toBe(true);
  });
  it('adds funds by their code, with the names it knows', async () => {
    const own = [...fundStore.getState?.().savedCodes ?? fundStore.state.savedCodes];
    render(<SharedFunds />);
    expect(screen.getByText(/Flexi Cap.*, Fund 120716/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Add/ }));
    await waitFor(() => expect(fundStore.state.savedCodes).toEqual([...new Set([...own, '122639', '120716'])]));
  });
  it('shows nothing while there is nothing to share', () => {
    items.current = { shared: { value: { stocks: [], funds: [] } } };
    expect(render(<><SharedStocks /><SharedFunds /></>).container.textContent).toBe('');
    items.current = {};
    expect(render(<><SharedStocks /><SharedFunds /></>).container.textContent).toBe('');
  });
});
