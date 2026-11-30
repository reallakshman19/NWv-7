// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FX_RATE_CACHE_KEYS } from '../macro/fxMath.js';
import { HealthPanel } from './HealthPanel.jsx';
import { healthStore } from './healthStore.js';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  healthStore.refresh();
  vi.restoreAllMocks();
});

describe('Market fallback coverage', () => {
  it('shows automatic delivery counts and identifies recovery paths without polling providers', () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    render(<HealthPanel />);
    fireEvent.click(screen.getByRole('tab', { name: 'Fallback Coverage' }));

    const table = within(screen.getByRole('table', { name: 'Market fallback coverage' }));
    const row = (name) => within(table.getByRole('row', { name }));
    for (const pair of ['USD/INR', 'EUR/INR', 'GBP/INR']) {
      const latest = row(new RegExp(`${pair}.*Daily reference.*2 / 3`));
      expect(latest.getByText('Shared ECB fixing')).toBeTruthy();
      expect(latest.getByText('Frankfurter → European Central Bank → AllRatesToday')).toBeTruthy();
    }
    expect(row(/USD\/INR.*Daily reference history/).getByText('1 / 3')).toBeTruthy();
    expect(row(/OMR\/INR.*Daily reference/).getByText('0 / 3')).toBeTruthy();
    expect(row(/OMR\/INR.*Daily reference/).getByText('Frankfurter on request')).toBeTruthy();
    expect(row(/BSE indices and equities/).getByText('0 / 3')).toBeTruthy();
    expect(row(/XAU\/USD.*Indicative/).getByText(/OANDA and GoldPrice.dev/)).toBeTruthy();
    expect(row(/Mutual fund NAV/).getByText('AMFI-published NAV')).toBeTruthy();
    const economy = row(/Economy news/);
    expect(economy.getByText('1 / 3')).toBeTruthy();
    expect(economy.getByText('Shared PIB release publisher')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('clears each supported FX cache key and sends the same keys to the in-flight invalidation listeners', () => {
    const protectedKey = 'nw7.market-portfolio.v1';
    for (const key of [...FX_RATE_CACHE_KEYS, protectedKey]) window.localStorage.setItem(key, '{}');
    const onPurge = vi.fn();
    window.addEventListener('nw7:cache-cleared', onPurge, { once: true });

    const result = healthStore.purgeCaches('fx');

    expect(result.persistentDeleted).toBe(true);
    expect(result.keysPurged).toEqual(FX_RATE_CACHE_KEYS);
    expect(result.keysPurged).toHaveLength(4);
    expect(onPurge).toHaveBeenCalledOnce();
    expect(onPurge.mock.calls[0][0].detail).toMatchObject({ target: 'fx', keysPurged: FX_RATE_CACHE_KEYS });
    for (const key of FX_RATE_CACHE_KEYS) expect(window.localStorage.getItem(key)).toBeNull();
    expect(window.localStorage.getItem(protectedKey)).toBe('{}');
  });
});
