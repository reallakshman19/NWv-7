// @vitest-environment jsdom
import React, { Suspense } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reopenPage, RouteChunkLoadError, serverAnswers } from './routeChunkRecovery.js';
import { openFile, tabFiles } from './tabFiles.js';

vi.mock('./routeChunkRecovery.js', async original => ({ ...(await original()), reopenPage: vi.fn(), serverAnswers: vi.fn() }));

const missing = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/Stocks.js'));
const pass = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => { vi.useFakeTimers(); reopenPage.mockReset().mockReturnValue(true); serverAnswers.mockReset().mockResolvedValue(true); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('the files of a tab', () => {
  it('come at once when they can', async () => {
    const load = vi.fn(async () => 'file');
    expect(await openFile(load, () => false)).toBe('file');
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('wait while there is no connection, without asking, and come once there is one', async () => {
    let away = true;
    const load = vi.fn(() => (away ? missing() : Promise.resolve('file'))), done = vi.fn();
    openFile(load, () => away).then(done);
    await pass(10 * 60_000);
    expect(load).toHaveBeenCalledTimes(1); expect(done).not.toHaveBeenCalled();
    away = false; await pass(1_000);
    expect(load).toHaveBeenCalledTimes(2); expect(done).toHaveBeenCalledWith('file');
  });
  it('get a few seconds more when the connection has only just come back', async () => {
    let away = true, asked = 0;
    serverAnswers.mockImplementation(async () => (asked += 1) >= 5);
    const load = vi.fn(() => (asked < 5 ? missing() : Promise.resolve('file'))), done = vi.fn();
    openFile(load, () => away).then(done); await pass(2_000); away = false; await pass(6_000);
    expect(done).toHaveBeenCalledWith('file'); expect(load).toHaveBeenCalledTimes(2); expect(reopenPage).not.toHaveBeenCalled();
  });
  it('need a fresh page in a browser that remembers the failure, and the waiting goes on until it is there', async () => {
    let away = true;
    const load = vi.fn(missing), settled = vi.fn();
    openFile(load, () => away).then(settled, settled); await pass(60_000); expect(reopenPage).not.toHaveBeenCalled();
    away = false; await pass(1_100);
    expect(load).toHaveBeenCalledTimes(2); expect(reopenPage).toHaveBeenCalledTimes(1);
    await pass(60_000); expect(settled).not.toHaveBeenCalled(); expect(reopenPage).toHaveBeenCalledTimes(1);
  });
  it('are given up when a fresh page has not helped', async () => {
    reopenPage.mockReturnValue(false); const failed = vi.fn();
    openFile(missing, () => false).catch(failed); await pass(1_100);
    expect(failed.mock.calls[0][0]).toBeInstanceOf(RouteChunkLoadError);
  });
  it('are given up without a fresh page while the server is silent, because that page would not come either', async () => {
    serverAnswers.mockResolvedValue(false); const load = vi.fn(missing), failed = vi.fn();
    openFile(load, () => false).catch(failed); await pass(5_000);
    expect(failed.mock.calls[0][0]).toBeInstanceOf(RouteChunkLoadError); expect(load).toHaveBeenCalledTimes(1); expect(serverAnswers).toHaveBeenCalledTimes(2); expect(reopenPage).not.toHaveBeenCalled();
  });
  it('are not asked for again when they came but do not work', async () => {
    const load = vi.fn(() => Promise.reject(new Error('broken program'))), failed = vi.fn();
    openFile(load, () => false).catch(failed); await pass(5_000);
    expect(failed.mock.calls[0][0].message).toBe('broken program'); expect(load).toHaveBeenCalledTimes(1); expect(reopenPage).not.toHaveBeenCalled();
  });
});

describe('the other tabs', () => {
  it('are fetched one after the other, and one that is missing does not stop the rest', async () => {
    const order = [], file = name => async () => { order.push(name); };
    await tabFiles({ a: file('a'), b: () => { order.push('b'); return missing(); }, c: file('c') }, () => false).fetchAhead();
    expect(order).toEqual(['a', 'b', 'c']);
  });
  it('are not fetched without a connection, or for a reader who saves data', async () => {
    const load = vi.fn(async () => {});
    await tabFiles({ a: load }, () => true).fetchAhead();
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
    await tabFiles({ a: load }, () => false).fetchAhead();
    delete navigator.connection;
    expect(load).not.toHaveBeenCalled();
  });
  it('open in the same moment once they were fetched, without any waiting words', async () => {
    const file = tabFiles({ stocks: async () => ({ default: () => <p>my stocks</p> }) }, () => false), Stocks = file.views.stocks;
    await file.fetchAhead();
    render(<Suspense fallback={<p>waiting</p>}><Stocks /></Suspense>);
    expect(screen.getByText('my stocks')).toBeTruthy(); expect(screen.queryByText('waiting')).toBeNull();
  });
  it('open by themselves on screen once the connection is back', async () => {
    let away = true;
    const { views: { stocks: Stocks }, show } = tabFiles({ stocks: () => (away ? missing() : Promise.resolve({ default: () => <p>my stocks</p> })) }, () => away); show('stocks');
    render(<Suspense fallback={<p>waiting</p>}><Stocks /></Suspense>); await pass(5_000);
    expect(screen.getByText('waiting')).toBeTruthy();
    away = false; await pass(1_500);
    expect(screen.getByText('my stocks')).toBeTruthy();
  });
  it('never load the page again while the reader is on another tab', async () => {
    const { views: { stocks: Stocks }, show } = tabFiles({ stocks: vi.fn(missing), funds: missing }, () => false); show('stocks');
    render(<Suspense fallback={<p>waiting</p>}><Stocks /></Suspense>); await pass(500);
    show('funds'); await pass(60_000); show(null); await pass(60_000); expect(serverAnswers).not.toHaveBeenCalled(); expect(reopenPage).not.toHaveBeenCalled();
    show('stocks'); await pass(2_000); expect(reopenPage).toHaveBeenCalledTimes(1); expect(screen.getByText('waiting')).toBeTruthy();
  });
});
