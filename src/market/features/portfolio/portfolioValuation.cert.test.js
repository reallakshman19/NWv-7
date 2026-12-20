import { describe, expect, it } from 'vitest';
import { describePortfolioValuation, portfolioMarketDay, replayPortfolioAsOf } from './portfolioValuation.js';
import { buildPortfolioCashFlows } from './portfolioCashFlows.js';

const buy = (instrumentKey = 'NSE:INFY', date = '2026-11-25') =>
  ({ id: instrumentKey + date, instrumentKey, date, type: 'BUY', quantity: 10, price: 100, fee: 0 });
const mark = (asOfDate, price = 120) => ({ asOfDate, price });
const day = '2026-12-04';
const value = (transactions, marks, asOfDay = day) => describePortfolioValuation(transactions, marks, asOfDay);

describe('Portfolio dated valuation', () => {
  it('separates dates in IST and uses an inclusive five-calendar-day window', () => {
    expect(portfolioMarketDay(Date.parse('2026-12-03T18:29:59Z'))).toBe('2026-12-03');
    expect(portfolioMarketDay(Date.parse('2026-12-03T18:30:00Z'))).toBe(day);
    const marks = { 'NSE:INFY': mark('2026-11-29') };
    expect(value([buy()], marks)).toMatchObject({
      status: 'DATED', date: '2026-11-29', totalCurrentValue: 1200, totalUnrealizedPnL: 200,
    });
    const result = value([buy()], marks, '2026-12-05');
    expect(result).toMatchObject({ status: 'HISTORICAL', date: '2026-11-29', totalCurrentValue: null,
      totalUnrealizedPnL: null, historicalValue: 1200 });
    expect(result.positions[0]).toMatchObject({ currentValue: 1200, markStatus: 'HISTORICAL' });
    expect(buildPortfolioCashFlows([buy()], result.usableMarks)).toMatchObject({ ok: true, terminalDate: '2026-11-29' });
  });

  it('keeps the recorded pre-purchase price visible but does not value the holding', () => {
    const marks = Object.freeze({ 'NSE:INFY': Object.freeze(mark('2026-11-29')) });
    const result = value([buy('NSE:INFY', '2026-12-01')], marks);
    expect(result).toMatchObject({ status: 'BEFORE_TRADE', totalCurrentValue: null, historicalValue: null });
    expect(result.positions[0]).toMatchObject({ markStatus: 'BEFORE_TRADE', currentValue: null,
      mark: { price: 120, date: '2026-11-29' }, remainingCostBasis: 1000 });
    expect(marks['NSE:INFY']).toEqual(mark('2026-11-29'));
  });

  it('also rejects a mark before a later partial sale', () => {
    const sale = { ...buy('NSE:INFY', '2026-12-04'), type: 'SELL', quantity: 3, price: 110 };
    const result = value([buy(), sale], { 'NSE:INFY': mark('2026-12-03') });
    expect(result).toMatchObject({ status: 'BEFORE_TRADE', totalCurrentValue: null });
    expect(result.positions[0]).toMatchObject({ currentQty: 7, realizedPnL: 30 });
  });

  it('does not aggregate mismatched dates even when each holding has a usable mark', () => {
    const result = value([buy(), buy('BSE:TCS')], {
      'NSE:INFY': mark('2026-12-02'), 'BSE:TCS': mark('2026-12-03', 200),
    });
    expect(result).toMatchObject({ status: 'MIXED_DATES', totalCurrentValue: null, historicalValue: null, date: null });
    expect(result.positions.map(x => x.currentValue).sort()).toEqual([1200, 2000]);
  });

  it('requires the portfolio date to cover closed positions too', () => {
    const closed = buy('BSE:TCS');
    const close = { ...closed, id:closed.id+'-sale', type: 'SELL', date: day };
    expect(value([buy(), closed, close], { 'NSE:INFY': mark('2026-12-03') })).toMatchObject({
      status: 'BEFORE_LEDGER', totalCurrentValue: null, historicalValue: null,
    });
  });

  it('does not invent a numeric total for future trades, future marks or missing marks', () => {
    const marks = { 'NSE:INFY': mark('2026-12-05') };
    expect(value([buy()], marks)).toMatchObject({ status: 'FUTURE_MARK', totalCurrentValue: null });
    expect(value([buy('NSE:INFY', '2026-12-05')], marks)).toMatchObject({ status: 'FUTURE_TRADE', totalCurrentValue: null });
    expect(value([buy()], {})).toMatchObject({ status: 'MISSING', totalCurrentValue: null });
  });

  it('uses zero only for a valid closed ledger and accepts a same-date manual mark', () => {
    expect(value([], {})).toMatchObject({ status: 'EMPTY', totalCurrentValue: null });
    expect(value([buy(), { ...buy(), id:buy().id+'-sale', date: day, type: 'SELL' }], {})).toMatchObject({ status: 'LIQUIDATED', totalCurrentValue: 0 });
    expect(value([buy('NSE:INFY', day)], { 'NSE:INFY': mark(day) })).toMatchObject({ status: 'DATED', totalCurrentValue: 1200 });
  });
});


describe('read-only holdings by date', () => {
  it('excludes a later trade and uses prices only from the selected day', () => {
    const txs = Object.freeze([buy(), { ...buy('NSE:INFY', day), type: 'SELL', quantity: 3 }]);
    const marks = Object.freeze({ 'NSE:INFY': mark('2026-12-03') });
    const historical = replayPortfolioAsOf(txs, marks, '2026-12-03', day);
    expect(historical).toMatchObject({ status: 'DATED', totalCurrentValue: 1200, transactionsCount: 1 });
    expect(historical.positions[0].currentQty).toBe(10);
    expect(replayPortfolioAsOf(txs, marks, '2026-12-02', day)).toMatchObject({ status: 'MISSING', totalCurrentValue: null });
    expect(replayPortfolioAsOf(txs, marks, day, day)).toMatchObject({ status: 'MISSING', totalCurrentValue: null });
    expect(replayPortfolioAsOf(txs, marks, day, day).positions[0].currentQty).toBe(7);
  });

  it('does not add together cross-date marks or use missing dates as today', () => {
    const txs = [buy(), buy('BSE:TCS')];
    const marks = { 'NSE:INFY': mark(day), 'BSE:TCS': mark('2026-12-03') };
    const result = replayPortfolioAsOf(txs, marks, day, day);
    expect(result.status).toBe('MISSING');
    expect(result.positions.filter(position => position.hasValuation)).toHaveLength(1);
    expect(result.totalCurrentValue).toBeNull();
    expect(replayPortfolioAsOf(txs, marks, '2026-12-05', day)).toBeNull();
    expect(replayPortfolioAsOf(txs, marks, '2026-11-31', day)).toBeNull();
    expect(replayPortfolioAsOf(txs, marks, '2026-11-01', day).status).toBe('EMPTY');
    expect(replayPortfolioAsOf([{ ...buy(), date: 'bad date' }], marks, day, day).status).toBe('INVALID_LEDGER');
  });
});
