import { describe, expect, it } from 'vitest';
import { describeFundNav, describeIndexObservation, selectTrackedQuoteDisplay } from './observationDisplay.js';

const now = Date.parse('2026-12-04T10:00:00Z');
const earlier = '2026-12-01T10:00:00.000Z';
const index = { name: 'NIFTY 50', symbol: '^NSEI', value: '24,200.25', quoteAt: earlier, sourceProvider: 'fixture-provider' };
const stock = { symbol: 'INFY', value: 1010, quoteAt: earlier, sourceProvider: 'fixture-provider',
  sourceAuthority: 'third-party', exchange: 'NSE', currency: 'INR' };
const fund = { schemeCode: '125497', nav: 89.25, date: '2026-12-03', delivery: 'provider',
  receipt: { checkedAt: '2026-12-04T09:00:00Z' } };

describe('Market observation display', () => {
  it('separates original instrument date from delivery and publication dates', () => {
    expect(describeIndexObservation({ ...index, fetchedAt: now, sourceMode: 'live' }, 'stale-cache', now))
      .toEqual({ value: 24200.25, observedAt: earlier, source: 'fixture-provider', status: 'Stale cached quote' });
    expect(describeIndexObservation(index, 'snapshot', now).status).toBe('Snapshot quote · 3 days old');
    expect(describeIndexObservation({ ...index, quoteAt: null, fetchedAt: now }, 'live', now)).toBeNull();
  });
  it('leaves unavailable and unpublishable observations blank instead of showing zero', () => {
    expect(describeIndexObservation(index, 'free-open-only', now)).toBeNull();
    expect(describeIndexObservation({ ...index, value: 0 }, 'snapshot', now)).toBeNull();
    expect(selectTrackedQuoteDisplay({ sourceMode: 'free-open-only', equities: [stock] }, now).size).toBe(0);
    expect(selectTrackedQuoteDisplay({ sourceMode: 'snapshot', equities: [
      { ...stock, exchange: 'BSE' }, { ...stock, currency: 'USD' }, { ...stock, quoteAt: null, timestamp: now },
    ] }, now).size).toBe(0);
  });
  it('preserves the tracked share clock and marks the stale snapshot', () => {
    const result = selectTrackedQuoteDisplay({ sourceMode: 'stale-snapshot', fetchedAt: now, equities: [stock] }, now);
    expect(result.get('INFY')).toEqual({ value: 1010, source: 'fixture-provider', observedAt: earlier, status: 'Stale snapshot quote' });
    expect(result.has('TCS')).toBe(false);
  });
  it('names the fund’s source and keeps the original NAV date on failure or retry', () => {
    expect(describeFundNav('125497', fund, 'ready')).toMatchObject({
      date: '2026-12-03', checkedAt: fund.receipt.checkedAt, source: 'AMFI via MFapi', status: 'Latest reported NAV',
    });
    for (const status of ['loading', 'cooldown', 'error']) {
      expect(describeFundNav('125497', fund, status)).toMatchObject({
        value: 89.25, date: '2026-12-03', status: 'Last verified NAV', retained: true, check: expect.stringMatching(/NAV/),
      });
    }
    expect(describeFundNav('125497', { ...fund, delivery: 'cache' }, 'ready').status).toBe('Last verified NAV');
  });
  it('does not turn the wrong scheme, imported history or bad date into a reported NAV', () => {
    for (const nav of [null, { ...fund, schemeCode: '125498' }, { ...fund, date: '2026-02-30' }, { ...fund, delivery: 'imported' }]) {
      expect(describeFundNav('125497', nav, 'error')).toMatchObject({
        value: null, date: null, source: null, status: 'NAV unavailable', check: 'NAV check failed',
      });
    }
  });
});
