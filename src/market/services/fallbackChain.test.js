import { describe, expect, it, vi } from 'vitest';
import { CADENCE_META, CADENCE_TYPES, resolveExchangeCadence, runFallbackChain } from './fallbackChain.js';

describe('fallbackChain & CADENCE taxonomy', () => {
  it('defines distinct telemetry labels for Live, End of Day, Last Traded, and Unavailable', () => {
    expect(CADENCE_META[CADENCE_TYPES.LIVE].label).toBe('Live');
    expect(CADENCE_META[CADENCE_TYPES.EOD].label).toBe('End of Day');
    expect(CADENCE_META[CADENCE_TYPES.LAST_TRADED].label).toBe('Last Traded');
    expect(CADENCE_META[CADENCE_TYPES.UNAVAILABLE].label).toBe('Unavailable');
  });

  it('short-circuits on first succeeding primary tier when pickBest is omitted', async () => {
    const tier2Run = vi.fn();
    const res = await runFallbackChain([
      { id: 'primary', label: 'Primary Feed', cadence: CADENCE_TYPES.LIVE, run: async () => ({ price: 2500 }) },
      { id: 'fallback-1', label: 'Backup Feed', cadence: CADENCE_TYPES.EOD, run: tier2Run },
    ], { recordFailures: false });

    expect(res.ok).toBe(true);
    expect(res.tier).toBe(1);
    expect(res.totalTiers).toBe(2);
    expect(res.cadence).toBe(CADENCE_TYPES.LIVE);
    expect(res.data).toEqual({ price: 2500 });
    expect(tier2Run).not.toHaveBeenCalled();
  });

  it('steps through 3 fallbacks when earlier sources fail and selects freshest via pickBest', async () => {
    const res = await runFallbackChain([
      { id: 't1', label: 'Tier 1', cadence: CADENCE_TYPES.EOD, run: async () => { throw new Error('404'); } },
      { id: 't2', label: 'Tier 2', cadence: CADENCE_TYPES.EOD, run: async () => ({ date: '2026-12-01', rate: 221.0 }) },
      { id: 't3', label: 'Tier 3', cadence: CADENCE_TYPES.EOD, run: async () => ({ date: '2026-12-03', rate: 224.5 }) },
    ], {
      recordFailures: false,
      pickBest: (cur, cand) => cand.date > cur.date,
    });

    expect(res.tier).toBe(3);
    expect(res.data.rate).toBe(224.5);
    expect(res.attempts).toHaveLength(3);
    expect(res.attempts[0].status).toBe('FAILED');
    expect(res.attempts[2].status).toBe('OK');
  });

  it('returns retained LAST_TRADED observation when all network tiers fail', async () => {
    const res = await runFallbackChain([
      { id: 't1', label: 'Tier 1', cadence: CADENCE_TYPES.LIVE, run: async () => { throw new Error('timeout'); } },
      { id: 't2', label: 'Tier 2', cadence: CADENCE_TYPES.EOD, run: async () => { throw new Error('offline'); } },
    ], {
      recordFailures: false,
      retained: () => ({ data: { rate: 223.4 }, sourceLabel: 'Cached session quote' }),
    });

    expect(res.ok).toBe(true);
    expect(res.retained).toBe(true);
    expect(res.cadence).toBe(CADENCE_TYPES.LAST_TRADED);
    expect(res.tier).toBe(3);
    expect(res.data.rate).toBe(223.4);
  });

  it('throws last error when all tiers and retained fallback fail', async () => {
    await expect(
      runFallbackChain([
        { id: 't1', label: 'Tier 1', cadence: CADENCE_TYPES.LIVE, run: async () => { throw new Error('boom'); } },
      ], { recordFailures: false })
    ).rejects.toThrow('boom');
  });

  it('never claims LIVE for hosted exchange widgets when opted out, failed, or outside market hours', () => {
    expect(resolveExchangeCadence({
      liveFeedsEnabled: false,
      sessionState: { isOpen: null },
      supportsIntraday: true,
    })).toBe(CADENCE_TYPES.HOSTED);

    expect(resolveExchangeCadence({
      liveFeedsEnabled: true,
      sessionState: { isOpen: false, label: 'After Hours' },
      supportsIntraday: true,
    })).toBe(CADENCE_TYPES.CLOSED);

    expect(resolveExchangeCadence({
      liveFeedsEnabled: true,
      sessionState: { isOpen: null },
      frameFailed: true,
      supportsIntraday: true,
    })).toBe(CADENCE_TYPES.UNAVAILABLE);

    expect(resolveExchangeCadence({
      liveFeedsEnabled: true,
      sessionState: { isOpen: null },
      frameFailed: false,
      supportsIntraday: true,
    })).toBe(CADENCE_TYPES.LIVE);
  });
});
