// @vitest-environment jsdom
import React, { Suspense } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_KEY } from '../../services/plannerAccount/accountOption.js';
import { PlannerTransferSheet } from './PlannerTransfer.jsx';

const fetched = vi.fn();
async function option(address) {
  vi.resetModules();
  vi.stubEnv('VITE_PLANNER_ACCOUNTS_URL', address);
  return import('./plannerAccountOption.js');
}
beforeEach(() => { localStorage.clear(); fetched.mockReset().mockRejectedValue(new TypeError('Failed to fetch')); vi.stubGlobal('fetch', fetched); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('the optional Planner account', () => {
  it('does not exist without an address', async () => {
    const { PlannerAccount, PlannerAccountEntry, accountTransferHint } = await option('');
    expect([PlannerAccount, PlannerAccountEntry, accountTransferHint()]).toEqual([null, null, undefined]);
  });
  it('is one entry in Transfer, and opens only when pressed', async () => {
    const { PlannerAccountEntry } = await option('https://accounts.example');
    const onOpen = vi.fn();
    render(<PlannerTransferSheet onClose={() => {}}><PlannerAccountEntry onOpen={onOpen} /></PlannerTransferSheet>);
    expect(screen.getByText(/works fully without one/)).toBeTruthy();
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Use an account' }));
    expect([onOpen.mock.calls.length, fetched.mock.calls.length]).toEqual([1, 0]);
  });
  it('shows nothing in Planner to someone who is signed out', async () => {
    const { PlannerAccount } = await option('https://accounts.example');
    const { container } = render(<Suspense fallback="loading"><PlannerAccount open={false} /></Suspense>);
    await waitFor(() => expect(container.textContent).toBe(''));
    expect(fetched).not.toHaveBeenCalled();
  });
  it('can be looked at and closed without signing in', async () => {
    const { PlannerAccount } = await option('https://accounts.example');
    const onClose = vi.fn();
    render(<Suspense fallback={null}><PlannerAccount open onClose={onClose} /></Suspense>);
    expect(await screen.findByText(/works fully without an account/)).toBeTruthy();
    expect(screen.getByText(/the person who runs the site could/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Enter your email address.');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect([onClose.mock.calls.length, fetched.mock.calls.length, localStorage.getItem(ACCOUNT_KEY)]).toEqual([1, 0, null]);
  });
  it('tells a signed-in person in one line when saving needs them', async () => {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ id: '0a000000-0000-4000-8000-00000000000a', email: 'amma@example.com', base: null }));
    const { PlannerAccount } = await option('https://accounts.example');
    const onOpen = vi.fn();
    render(<Suspense fallback={null}><PlannerAccount open={false} onOpen={onOpen} /></Suspense>);
    expect((await screen.findByRole('status')).textContent).toMatch(/Sign in again.*stays on this device/);
    fireEvent.click(screen.getByRole('button', { name: 'Account options' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
