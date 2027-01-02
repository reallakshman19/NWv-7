// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The whole Planner page for someone who never asked for an account, on a site where accounts are switched on.
vi.mock('../components/Header', () => ({ default: ({ actions }) => <header>{actions}</header> }));
vi.mock('../viewModels/useShellRuntimeProps', () => ({ useShellRuntimeProps: () => ({}) }));
const settings = { upAhead: {} };
vi.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings }) }));
vi.mock('../features/civic/useCivicNotices.js', () => ({ useCivicNotices: () => ({ plannerUpdates: [] }) }));
vi.mock('../data/datasets/upAheadDataset', () => ({ load: () => new Promise(() => {}) }));
const signInLoaded = vi.fn();
vi.mock('gotrue-js', () => { signInLoaded(); return { default: class { api = {}; currentUser() { return null; } } }; });

async function openPlanner(address) {
  vi.resetModules();
  vi.stubEnv('VITE_PLANNER_ACCOUNTS_URL', address);
  const { default: MyPlannerPage } = await import('./MyPlannerPage.jsx');
  const { default: plannerStorage } = await import('../utils/plannerStorage.js');
  const { toLocalDateKey } = await import('../utils/dateKey.js');
  plannerStorage.addItem(toLocalDateKey(new Date()), { title: 'Dentist' });
  render(<MyPlannerPage />);
  await screen.findAllByText('Dentist');
  return plannerStorage;
}
const fetched = vi.fn(() => Promise.reject(new TypeError('offline')));
const toAccounts = () => fetched.mock.calls.filter(([url]) => String(url).includes('accounts.example'));
beforeEach(() => { localStorage.clear(); signInLoaded.mockClear(); fetched.mockClear(); vi.stubGlobal('fetch', fetched); vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('Planner without an account', () => {
  it('opens and works with no sign-in, hint or request, and shows only a plain icon and an entry in Transfer', async () => {
    const plannerStorage = await openPlanner('https://accounts.example');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.textContent).not.toMatch(/account|sign in/i);
    fireEvent.click(screen.getByRole('button', { name: '+ Add item' }));
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Groceries' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
    expect(Object.values(plannerStorage.getPlan()).flat().map(item => item.title)).toEqual(['Dentist', 'Groceries']);
    expect([signInLoaded.mock.calls.length, toAccounts().length]).toEqual([0, 0]);

    const icon = screen.getByRole('button', { name: 'Account (optional)' });
    expect(icon.textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(signInLoaded).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Use an account' }));
    expect(await screen.findByRole('dialog', { name: 'Use an account' })).toBeTruthy();
    expect(signInLoaded).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(document.body.textContent).not.toMatch(/account|sign in/i);
    fireEvent.click(icon);
    expect(await screen.findByRole('dialog', { name: 'Use an account' })).toBeTruthy();
    expect(toAccounts()).toHaveLength(0);
  });
  it('has no icon or entry at all where accounts are off', async () => {
    await openPlanner('');
    expect(screen.queryByRole('button', { name: /account/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
    expect(screen.getByText(/stored only in this browser/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/account|sign in/i);
  });
});
