// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiTierDeck } from './MultiTierDeck.jsx';
import { CADENCE_TYPES } from '../services/fallbackChain.js';
import { liveFeedsStore } from '../services/liveFeedsPreference.js';

describe('MultiTierDeck preflight and cross-origin load recovery', () => {
  beforeEach(() => {
    localStorage.clear();
    liveFeedsStore.setEnabled(true);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('fails closed when an embed tier fails checkPriceSourceRequest preflight', () => {
    render(
      <MultiTierDeck
        title="Unapproved Embed Test"
        tiers={[
          {
            id: 'unapproved-embed',
            sourceId: 'plenitude-nse-indices',
            label: 'Evil Mirror',
            publisher: 'Unknown',
            kind: 'plenitude',
            cadence: CADENCE_TYPES.LIVE,
            instrument: {
              type: 'INDEX',
              instrumentId: 'INDEX:NSE:NIFTY50',
              currency: 'INR',
              displayName: 'NIFTY 50',
            },
            buildUrl: () => 'https://evil.example.invalid/embed/indices?list=nifty-50',
          },
          {
            id: 'official-fallback',
            label: 'Official NSE',
            publisher: 'NSE India',
            kind: 'links',
            cadence: CADENCE_TYPES.LAST_TRADED,
            links: [{ label: 'NSE Indices', href: 'https://www.nseindia.com/market-data/live-market-indices' }],
          },
        ]}
      />
    );

    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('alert').textContent).toMatch(/blocked by NewsnWeather source qualification/i);
    fireEvent.click(screen.getByRole('button', { name: /Try Next Source/i }));
    expect(screen.getByRole('link', { name: /NSE Indices/i })).toBeTruthy();
  });

  it('holds Connecting before onLoad, stays HOSTED without pulse on unverified load, upgrades only on origin handshake, and recovers on timeout', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T06:00:00Z'));

    render(
      <MultiTierDeck
        title="Plenitude Recovery Deck"
        tiers={[
          {
            id: 'plenitude-live-test',
            sourceId: 'plenitude-nse-indices',
            label: 'Plenitude Indices',
            shortLabel: 'Plenitude',
            publisher: 'Plenitude Connect',
            kind: 'plenitude',
            cadence: CADENCE_TYPES.LIVE,
            exchangeSessionSensitive: true,
            instrument: {
              type: 'INDEX',
              instrumentId: 'INDEX:NSE:NIFTY50',
              currency: 'INR',
              displayName: 'NIFTY 50',
            },
            buildUrl: () => 'https://www.plenitude.co.in/embed/indices?list=nifty-50',
          },
          {
            id: 'official-fallback',
            label: 'Official NSE',
            publisher: 'NSE India',
            kind: 'links',
            cadence: CADENCE_TYPES.LAST_TRADED,
            links: [{ label: 'NSE Portal', href: 'https://www.nseindia.com/' }],
          },
        ]}
      />
    );

    expect(screen.getByRole('status').textContent).toMatch(/Connecting to Plenitude Connect/i);
    expect(screen.queryAllByText('Live')).toHaveLength(0);

    const frame = document.querySelector('iframe');
    expect(frame).toBeTruthy();
    expect(frame.getAttribute('data-loaded')).toBe('false');

    // Simulated Chromium load (including chrome-error:// when blocked) must NEVER show LIVE
    fireEvent.load(frame);
    expect(frame.getAttribute('data-loaded')).toBe('true');
    expect(screen.queryAllByText('Live')).toHaveLength(0);
    expect(screen.getAllByText('Hosted').length).toBeGreaterThan(0);
    expect(document.querySelector('.nw-cadence__pulse')).toBeNull();

    // Only an origin-matched readiness handshake promotes to LIVE
    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        origin: 'https://www.plenitude.co.in',
        source: frame.contentWindow,
        data: { type: 'newsapp-embed-ready', live: true },
      }));
    });
    expect(screen.getAllByText('Live').length).toBeGreaterThan(0);
    expect(document.querySelector('.nw-cadence__pulse')).toBeTruthy();

    // Selecting the embed tier again resets loaded state and recovers after timeout.
    fireEvent.click(screen.getByRole('button', { name: /Source 1/i }));
    fireEvent.click(screen.getByRole('button', { name: /Primary/i }));
    expect(screen.getByRole('status').textContent).toMatch(/Connecting/i);

    act(() => {
      vi.advanceTimersByTime(12100);
    });
    expect(screen.getByRole('alert').textContent).toMatch(/Plenitude Indices could not load/i);
    expect(document.querySelector('iframe')?.hidden).toBe(true);
  });
});
