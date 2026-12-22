/** The reader's own data: holdings, fund figures, notes, stock names. All prices are made up. */
import { describe, expect, it } from 'vitest';
import { buildDemoSamplePortfolioPayload } from '../../market/features/portfolio/demoSamplePortfolio.js';
import { replayPortfolio } from '../../market/features/portfolio/portfolioAccounting.js';
import { compareFunds, houseOf, kindOf, sipValue, sliceRange, worstFall } from './fundViews.js';
import { cleanAssets, ledgerRows, totalsOf, valueHoldings } from './holdings.js';
import { mineMatcher } from './news.js';
import { NSE_NAMES, searchStocks, stockName } from './nseNames.js';
import { targetIn } from './notes.js';

const DAY = '2026-12-21';
const rates = { dates: ['2026-12-18', DAY], rates: { INR: [90, 92], OMR: [0.3845, 0.3845] } };
const buy = (id, instrumentKey, quantity, price, extra = {}) => ({
  id, type: 'BUY', instrumentKey, date: '2025-01-10', sequenceIndex: 0, quantity, price, fee: 0, ...extra,
});

describe('holdings', () => {
  it('match the app\'s own accounting on the sample portfolio', () => {
    const { transactions } = buildDemoSamplePortfolioPayload(DAY);
    const expected = replayPortfolio(transactions, {}).positions.filter(row => row.units > 0);
    const rows = ledgerRows(transactions, [], DAY);
    expect(rows.map(row => row.instrumentKey).sort()).toEqual(expected.map(row => row.instrumentKey).sort());
    for (const row of rows) {
      const own = expected.find(other => other.instrumentKey === row.instrumentKey);
      expect(row.units).toBeCloseTo(own.units, 3);
      expect(row.paid).toBeCloseTo(own.basis ?? own.costBasis, 2);
      expect(row.broken).toBe(false);
    }
  });

  it('a split changes units, not cost, and a missing charge is flagged', () => {
    const [row] = ledgerRows([buy('a', 'NSE:INFY', 10, 100, { fee: null })],
      [{ id: 'e1', type: 'SPLIT', instrumentKey: 'NSE:INFY', date: '2025-06-02', numerator: 2, denominator: 1, sequenceIndex: 0 }], DAY);
    expect(row).toMatchObject({ units: 20, paid: 1000, noCharges: true });
  });

  it('prices funds, gold and cash, and leaves stocks without a price blank', () => {
    const ledger = ledgerRows([buy('a', 'FUND:122639', 100, 50), buy('b', 'NSE:RELIANCE', 2, 1000)], [], DAY);
    const assets = cleanAssets([
      { id: 'g', kind: 'gold', karat: 22, quantity: 10, paid: 50_000 },
      { id: 'c', kind: 'cash', currency: 'OMR', quantity: 100, paid: null },
      { id: 'bad', kind: 'cash', currency: 'XXX', quantity: 5, paid: null }, { id: 'zero', kind: 'gold', karat: 24, quantity: 0, paid: null },
    ]);
    expect(assets.map(row => row.id)).toEqual(['g', 'c']);
    const rows = valueHoldings({ ledger, assets, rates, gold: { symbol: 'XAU', usd: 31.1034768 * 100, at: 5 }, fund: code => (code === '122639' ? { nav: 60, date: DAY, name: 'Sample Flexi' } : null) });
    const by = Object.fromEntries(rows.map(row => [row.name, row]));
    expect(by['Sample Flexi']).toMatchObject({ value: 6000, by: 'NAV' });
    expect(by['Sample Flexi'].gain).toBeCloseTo(0.2, 6);
    expect(by['Gold 22K'].value).toBeCloseTo(100 * 92 * 10 * 22 / 24, 0);
    expect(by['Cash, OMR'].value).toBeCloseTo(100 * 92 / 0.3845, 2);
    expect(by['Reliance Industries'].value).toBeNull();
    const totals = totalsOf(rows);
    expect(totals).toMatchObject({ priced: 3, all: 4 });
    expect(totals.gain).toBeCloseTo((6000 + by['Gold 22K'].value) / 55_000 - 1, 6);
  });

  it('a typed price is used until the fund has a newer NAV', () => {
    const ledger = ledgerRows([buy('a', 'FUND:122639', 100, 50)], [], DAY);
    const value = navDate => valueHoldings({ ledger, assets: [], marks: { [ledger[0].key]: { price: 70, asOfDate: '2026-12-18' } }, fund: () => ({ nav: 60, date: navDate, name: 'F' }) })[0];
    expect(value('2026-12-17')).toMatchObject({ by: 'typed', value: 7000 });
    expect(value('2026-12-18')).toMatchObject({ by: 'NAV', value: 6000 });
  });
});

describe('fund figures', () => {
  // One NAV a day for four years, rising 0.02% a day, with one 20% fall and recovery.
  const start = Date.parse('2022-12-21T00:00:00Z');
  const days = Array.from({ length: 1462 }, (_, index) => ({
    date: new Date(start + index * 86_400_000).toISOString().slice(0, 10), nav: 100 * 1.0002 ** index * (index >= 700 && index < 720 ? 0.8 : 1),
  }));

  it('cuts a range from its first day, and keeps short histories whole', () => {
    expect(sliceRange(days, '1Y')[0].date).toBe('2025-12-21');
    expect(sliceRange(days, '5Y')).toHaveLength(days.length);
    expect(sliceRange(days, 'ALL')).toHaveLength(days.length);
  });
  it('finds the worst fall', () => {
    const fall = worstFall(days);
    expect(fall.fall).toBeCloseTo(-0.2, 2);
    expect(fall.from < fall.to).toBe(true);
    expect(worstFall(days.slice(0, 50))).toBeNull();
  });
  it('a monthly plan buys on each month\'s first NAV day, and needs enough history', () => {
    const flat = days.map(point => ({ ...point, nav: 50 }));
    expect(sipValue(flat, 10_000, 3)).toEqual({ paid: 360_000, value: 360_000 });
    expect(sipValue(days, 10_000, 3).value).toBeGreaterThan(360_000);
    expect(sipValue(days, 10_000, 5)).toBeNull();
  });
  it('compares funds from the same first day', () => {
    const other = days.map(point => ({ ...point, nav: 200 }));
    const result = compareFunds([{ code: '1001', name: 'A', history: days }, { code: '1002', name: 'B', history: other }], '1Y');
    expect(result.rows.map(row => row.points[0].value)).toEqual([100, 100]);
    expect(result.rows[0].gain).toBeCloseTo(1.0002 ** 365 - 1, 3);
    expect(result.rows[1].gain).toBeCloseTo(0, 6);
    expect(compareFunds([{ code: '1001', name: 'A', history: days }, { code: '1002', name: 'B', history: [] }], '1Y')).toBeNull();
  });
  it('reads the fund house and category from a name', () => {
    expect(houseOf('Franklin India Flexi Cap Fund')).toBe('Franklin India');
    expect(houseOf('Somebody Else Fund')).toBe('Other');
    expect(kindOf('SBI Small Cap Fund - Direct')).toBe('Small cap');
    expect(kindOf('UTI Nifty 50 Index Fund')).toBe('Index fund or ETF');
  });
});

describe('stock names and notes', () => {
  it('every name has a usable, unique symbol', () => {
    const symbols = NSE_NAMES.map(row => row.symbol);
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(symbols.length).toBeGreaterThan(200);
    for (const symbol of symbols) expect(symbol).toMatch(/^[A-Z0-9&-]{1,20}$/);
  });
  it('finds by symbol, name and other words', () => {
    expect(searchStocks('relian', 5)[0].symbol).toBe('RELIANCE');
    expect(searchStocks('state bank', 5)[0].symbol).toBe('SBIN');
    expect(searchStocks('sbi', 5).map(row => row.symbol)).toContain('SBIN');
    expect(searchStocks('', 5)).toEqual([]);
    expect(stockName('NOTREAL')).toBeNull();
  });
  it('reads a target from a note', () => {
    expect(targetIn('Buy below 1,150. Target 1,500')).toBe(1500);
    expect(targetIn('target price: Rs 2,000.50 by March')).toBe(2000.5);
    expect(targetIn('No number, target soon')).toBeNull();
    expect(targetIn(null)).toBeNull();
  });
  it('"Mine" matches names and short symbols, not parts of other words', () => {
    const mine = mineMatcher(['NSE:RELIANCE', 'NSE:LT', 'NSE:BEL'], ['Parag Parikh Flexi Cap Fund - Direct']);
    for (const title of ['Reliance Industries to raise funds', 'LT wins order', 'BEL up 3%', 'Parag Parikh fund adds stocks']) expect(mine(title), title).toBe(true);
    for (const title of ['Belgium votes', 'Results lt expectations', 'Label maker lists today', 'Markets fall']) expect(mine(title), title).toBe(false);
    expect(mineMatcher([], [])('Reliance')).toBe(false);
  });
});
