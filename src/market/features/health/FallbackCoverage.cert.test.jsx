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
    fireEvent.click(screen.getByRole('tab', { name: 'Source Coverage' }));

    const table = within(screen.getByRole('table', { name: 'Market source coverage' }));
    const row = (name) => within(table.getByRole('row', { name }));
    for (const pair of ['USD/INR', 'EUR/INR', 'GBP/INR']) {
      const latest = row(new RegExp(`^${pair}Daily referenceEOD 2 / 3`));
      expect(latest.getByText('Shared ECB reference fixing')).toBeTruthy();
      expect(latest.getByText(/Frankfurter \/latest \(ECB\) → ECB SDMX Data API → AllRatesToday Mirror/)).toBeTruthy();
    }
    expect(row(/USD\/INR.*Daily reference history/).getByText('1 / 3')).toBeTruthy();
    expect(row(/USD\/INR.*Daily reference history/).queryByText(/AllRatesToday Mirror history/)).toBeNull();
    expect(row(/OMR\/INR.*Daily reference and history/).getByText('1 / 3')).toBeTruthy();
    expect(row(/OMR\/INR.*Daily reference and history/).getByText(/Currency API \(Pages CDN primary \/ jsDelivr mirror\)/)).toBeTruthy();
    expect(row(/NSE indices and equities/).getByText('0 / 3')).toBeTruthy();
    expect(row(/Global indices/).getByText('0 / 3')).toBeTruthy();
    expect(row(/Precious metals \(XAU \/ XAG\)/).getByText('0 / 3')).toBeTruthy();
    expect(row(/Mutual fund NAV/).getByText('1 / 3')).toBeTruthy();
    expect(row(/IPO, NFO and market calendar/).getByText('0 / 3')).toBeTruthy();
    const economy = row(/Economy news/);
    expect(economy.getByText('1 / 3')).toBeTruthy();
    expect(economy.getByText('Shared PIB release publisher')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('clears each supported FX cache key and sends the same keys to the in-flight invalidation listeners', () => {
    const protectedKey = 'newsapp.market-portfolio.v1';
    for (const key of [...FX_RATE_CACHE_KEYS, protectedKey]) window.localStorage.setItem(key, '{}');
    const onPurge = vi.fn();
    window.addEventListener('newsapp:cache-cleared', onPurge, { once: true });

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
