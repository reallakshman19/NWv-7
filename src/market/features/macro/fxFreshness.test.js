import { describe, expect, it } from 'vitest';
import { canConvertFxRate, evaluateEcbFxObservation, evaluateFxRateObservation, isEcbFixingDay } from './fxFreshness.js';

describe('ECB USD/INR publication freshness', () => {
  it('keeps Friday current until Monday’s expected publication and expires it after two misses', () => {
    const date = '2026-11-27';
    const rate = { date, rate: 93, referenceProvider: 'ecb', checkedAt: Date.parse('2026-12-01T15:15:00Z') };
    const mondayBeforeDeadline = Date.parse('2026-11-30T15:14:59Z');
    const mondayDeadline = Date.parse('2026-11-30T15:15:00Z');
    const tuesdayDeadline = Date.parse('2026-12-01T15:15:00Z');

    expect(evaluateFxRateObservation(rate, mondayBeforeDeadline)).toMatchObject({
      freshness: 'FRESH', missedExpectedFixings: 0, asOf: Date.parse(date)
    });
    expect(evaluateFxRateObservation(rate, mondayDeadline)).toMatchObject({
      freshness: 'DATED_WARNING', missedExpectedFixings: 1, receiptState: 'READY'
    });
    expect(canConvertFxRate(rate, mondayDeadline)).toBe(true);
    expect(evaluateFxRateObservation(rate, tuesdayDeadline)).toMatchObject({
      freshness: 'EXPIRED', missedExpectedFixings: 2, isHistorical: true, receiptState: 'HISTORICAL'
    });
    expect(canConvertFxRate(rate, tuesdayDeadline)).toBe(false);
  });

  it('uses the Paris summer clock for the publication deadline', () => {
    const friday = '2026-07-17';
    expect(evaluateEcbFxObservation(friday, Date.parse('2026-07-20T14:14:59Z'))?.missedExpectedFixings).toBe(0);
    expect(evaluateEcbFxObservation(friday, Date.parse('2026-07-20T14:15:00Z'))?.missedExpectedFixings).toBe(1);
    expect(evaluateEcbFxObservation('2026-07-20', Date.parse('2026-07-20T14:03:00Z'))?.missedExpectedFixings).toBe(0);
  });

  it.each([
    // Good Friday and Easter Monday bridge April 2 to April 7 in 2026.
    ['2026-04-02', '2026-04-07T14:14:59Z', '2026-04-07T14:15:00Z'],
    // Christmas and Boxing Day bridge December 24 to December 27 in 2024.
    ['2024-12-24', '2024-12-27T15:14:59Z', '2024-12-27T15:15:00Z'],
    // New Year’s Day and the following weekend bridge December 31 to January 4.
    ['2026-12-31', '2027-01-04T15:14:59Z', '2027-01-04T15:15:00Z'],
    // Labour Day falls on a Friday in 2026.
    ['2026-04-30', '2026-05-04T14:14:59Z', '2026-05-04T14:15:00Z']
  ])('holds the last %s fixing across TARGET closures', (date, beforeDeadline, deadline) => {
    expect(evaluateEcbFxObservation(date, Date.parse(beforeDeadline))?.missedExpectedFixings).toBe(0);
    expect(evaluateEcbFxObservation(date, Date.parse(deadline))?.missedExpectedFixings).toBe(1);
  });

  it('requires a valid fixing date and counts weekdays outside the TARGET closure list', () => {
    const now = Date.parse('2026-05-15T13:00:00Z');
    expect(isEcbFixingDay('2026-05-14')).toBe(true); // Ascension Day is an ECB office holiday.
    expect(evaluateEcbFxObservation('2026-05-13', now)?.missedExpectedFixings).toBe(1);
    expect(evaluateEcbFxObservation('2026-05-16', now)).toBeNull();
    expect(evaluateEcbFxObservation('2026-04-06', now)).toBeNull();
    expect(evaluateEcbFxObservation('2026-02-30', now)).toBeNull();
    expect(evaluateEcbFxObservation('2026-05-18', now)).toBeNull();
  });

  it('keeps the elapsed-time cutoff for rates without the ECB reference basis', () => {
    const rate = { date: '2026-11-27', rate: 220, base: 'OMR', quote: 'INR' };
    const mondayMorning = Date.parse('2026-11-30T01:40:00Z');
    expect(evaluateFxRateObservation(rate, mondayMorning)?.freshness).toBe('EXPIRED');
    expect(canConvertFxRate(rate, mondayMorning)).toBe(false);
  });
});
