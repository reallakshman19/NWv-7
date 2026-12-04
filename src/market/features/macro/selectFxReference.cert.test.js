import { describe, expect, it } from 'vitest';
import { selectFxReference } from './selectFxReference.js';

const now = Date.parse('2026-12-04T10:00:00Z');
const usd = { base: 'USD', quote: 'INR', referenceProvider: 'ecb', date: '2026-12-03', rate: 88.42 };
const omr = { base: 'OMR', quote: 'INR', date: '2026-12-03', rate: 229.96 };
const entry = value => ({ status: 'ready', value });
const select = (rates, base) => selectFxReference(rates, base, now);

describe('Shared dated FX display selection', () => {
  it('does not promote a wrong pair, unqualified USD, future date or invalid value', () => {
    for (const row of [{ ...usd, base: 'EUR' }, { ...usd, quote: 'GBP' }, { ...usd, referenceProvider: null },
      { ...usd, date: '2026-12-07' }, { ...usd, rate: 0 }]) {
      const rates = { 'USD/INR': entry(row) };
      expect(select(rates, 'USD')).toMatchObject({ rate: null, date: null, status: 'Unavailable' });
      expect(select(rates, 'OMR')).toMatchObject({ rate: null, usePeg: false });
    }
  });
  it('preserves historical provenance without offering an expired rate as current', () => {
    const value = { ...usd, date: '2026-11-30', checkedAt: now, deliverySource: 'frankfurter' };
    expect(select({ 'USD/INR': entry(value) }, 'USD')).toMatchObject({
      rate: null, historical: true, status: 'Historical only', date: value.date, observed: value
    });
    expect(select({ 'USD/INR': entry(value) }, 'OMR').rate).toBeNull();
  });
  it('uses a newer date before choosing between direct OMR and the peg', () => {
    const rates = { 'USD/INR': entry(usd), 'OMR/INR': entry(omr) };
    expect(select(rates, 'OMR')).toMatchObject({ rate: omr, usePeg: false });
    rates['OMR/INR'] = entry({ ...omr, date: '2026-12-02' });
    expect(select(rates, 'OMR')).toMatchObject({ date: usd.date, status: 'Peg estimate', usePeg: true });
  });
  it('separates a failed direct check from retention of the underlying peg source', () => {
    const rates = { 'USD/INR': entry(usd), 'OMR/INR': { status: 'error', error: 'offline' } };
    expect(select(rates, 'OMR')).toMatchObject({ error: true, retained: false, usePeg: true, date: usd.date });
    rates['USD/INR'] = { ...entry(usd), status: 'error', error: 'offline' };
    expect(select(rates, 'OMR')).toMatchObject({ error: true, retained: true, usePeg: true, date: usd.date });
  });
});
