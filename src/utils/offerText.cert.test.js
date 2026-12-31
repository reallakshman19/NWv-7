import { describe, expect, it } from 'vitest';
import { offerBenefit, offerEnd } from './offerText.js';

// Inputs the universal-offers-v3 module got wrong when its own code was run on
// 31 December 2026. Its answer is in the comment beside each one.
const NOW = Date.parse('2026-12-31T08:00:00Z');
const INDIA = 330, MUSCAT = 240;
const benefit = text => { const found = offerBenefit(text); return found && [found.kind, found.text]; };
const end = (text, seen = NOW, offset = INDIA) => offerEnd(text, seen, offset)?.endDateKey ?? null;

describe('discount text', () => {
  it.each([
    ['Up to ₹10,000 instant discount', ['amountOff', 'Up to ₹10,000 instant discount']], // price 10000
    ['Flat ₹2,000 off on phones', ['amountOff', 'Flat ₹2,000 off']], // price 2000
    ['10% cashback on ₹5,000', ['cashback', '10% cashback']], // ₹10 cashback
    ['Up to 50% off on 3 items', ['percent', 'Up to 50% off']], // least spend ₹3
    ['100% cotton shirts, 20% off', ['percent', '20% off']], // 100% off
    ['Buy 2 for OMR 5', ['bundle', 'Buy 2 for OMR 5']], // price OMR 2
    ['3 nights from AED 999', ['from', 'from AED 999']], // AED 3
    ['Fares from 14 Jan at ₹4,999', ['from', 'at ₹4,999']], // ₹14
  ])('%s', (text, expected) => expect(benefit(text)).toEqual(expected));

  it.each([
    ['20% to 50% off on selected items', ['percent', '20% to 50% off']],
    ['50% Flat', ['percent', '50% Flat']],
    ['Flat 30% on shoes', ['percent', 'Flat 30%']],
    ['Buy 2 get 1 free', ['bundle', 'Buy 2 get 1 free']],
    ['Buy 1 shirt get 1 free', ['bundle', 'Buy 1 shirt get 1 free']],
    ['Body Care 3.250 OMR Large Candles 6 OMR Hand Soap 2 OMR', null],
    ['100% off', null],
    ['New collection in store', null],
    ['خصم 50% على كل شيء', null],
    ['', null],
  ])('reads what a mall writes: %s', (text, expected) => expect(benefit(text)).toEqual(expected));
});

describe('last day', () => {
  it.each([
    ['Valid until 25 December', '2026-12-25'], // 25 December 2027, so an ended offer came back
    ['Sale 28 Dec - 5 Jan', '2027-01-05'], // started 2027-12-28, after its own end
    ['Offer 10-15 Jan 2027', '2027-01-15'], // no date
    ['Offer 10–15 January 2027', '2027-01-15'], // the whole run stopped
    ['Valid until 13/01/2027', '2027-01-13'], // no date
    ['Valid till 31.01.2027', '2027-01-31'], // no date
    ['العرض ساري حتى ١٥ يناير', null], // the whole run stopped
    ['Valid at all stores until Friday', null], // every Friday, for ever
  ])('%s', (text, expected) => expect(end(text)).toBe(expected));

  it('takes the last day to book, not the days of travel', () => {
    expect(end('Book by 3 January 2027 for travel until 31 October 2027')).toBe('2027-01-03');
    expect(end('Travel until 31 October 2027')).toBeNull();
    expect(end('Up to 50% off until Dec 31, 2026')).toBe('2026-12-31');
    expect(end('Offer Until 31/01/2027')).toBe('2027-01-31');
  });

  it('refuses a day that does not exist', () => {
    expect(end('Valid until 31 February 2027')).toBeNull();
    expect(end('Valid until 13/13/2027')).toBeNull();
  });

  it('ends at local midnight, also in a half-hour zone', () => {
    // The module kept a Chennai offer until 05:30 the next morning.
    expect(offerEnd('Valid until 31 December 2026', NOW, INDIA).endsAt).toBe(Date.parse('2026-12-31T18:30:00Z'));
    expect(offerEnd('Offer Until 31/12/2026', NOW, MUSCAT).endsAt).toBe(Date.parse('2026-12-31T20:00:00Z'));
  });

  it('reads the same offer the same way on two days', () => {
    const text = 'Valid till 3 January';
    expect(end(text, NOW)).toBe(end(text, NOW + 86400000));
  });
});
