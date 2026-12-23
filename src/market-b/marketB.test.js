import { describe, expect, it } from 'vitest';
import { barsOf, studiesOf, vwap, withPrice } from './chartData.js';
import { toCsv } from './exportRows.js';
import { ago, formatCount, formatKind, formatMove, formatPrice, moveOf } from './format.js';
import { monthsUntil, pathOfGoal, pathOfNeed, planGoal, transferCost } from './goalMath.js';
import { liveHoldings, lossesToUse, mixOf, rebalance, totalsOf } from './portfolioMath.js';
import { PANELS, READY_LAYOUTS } from './panels/registry.js';
import { addressOf, MARKET_B_TABS, parseAddress } from './registry.js';
import { FIELDS, fromRows, inWords, read, toRows } from './rules.js';

describe('addresses', () => {
  it('survive the round trip, and a wrong one opens the first page', () => {
    for (const tab of MARKET_B_TABS) for (const sub of tab.subs.length ? tab.subs : [{ id: null }]) expect(parseAddress(new URLSearchParams(addressOf({ tab: tab.id, sub: sub.id }).split('?')[1]))).toMatchObject({ tab: tab.id, sub: sub.id });
    expect(parseAddress(new URLSearchParams('tab=nothing&sub=x'))).toMatchObject({ tab: 'desk', sub: null });
  });
});
describe('figures', () => {
  it('read the Indian way', () => {
    expect([formatCount(7_800_000), formatCount(12_000_000), formatCount(950), formatCount(null)]).toEqual(['78.0L', '1.20Cr', '950', '–']);
    expect([formatMove(1.234), formatMove(-1.2), formatMove(0.001), formatMove(null)]).toEqual(['+1.23%', '−1.20%', '0.00%', '–']);
    expect([formatPrice(1200, 'NSE_EQ|X'), formatPrice(0.3845, 'FX|USD/OMR'), formatKind(5.234, 'times'), formatKind(true, 'number')]).toEqual(['1,200.00', '0.3845', '5.2x', 'Yes']);
    expect(moveOf({ ltp: 110, prev: 100 })).toBeCloseTo(10); expect(moveOf({ ltp: 110 })).toBeNull();
    expect(ago(0, 1)).toBe('never'); expect(ago(1_000, 61_000)).toBe('60 s ago');
  });
});
describe('rules', () => {
  it('go from text to rows and back without changing what they mean', () => {
    for (const rule of ['VOLUME_X > 2 and PRICE > VWAP and CHANGE > 1', 'RSI < 32 or RSI > 70', 'PRICE >= SMA200 * 1.05']) {
      const parts = toRows(rule); expect(parts).not.toBeNull();
      const value = name => ({ VOLUME_X: 3, PRICE: 105, VWAP: 100, CHANGE: 2, RSI: 30, SMA200: 100 }[name]);
      expect(read(fromRows(parts)).run(value)).toBe(read(rule).run(value));
    }
  });
  it('that are too free for rows stay as text, and broken ones say why', () => {
    expect(toRows('PRICE > 1 and (CHANGE > 2 or RSI < 30)')).toBeNull();
    expect(read('PRICE >').error).toMatch(/stops too early/);
    for (const bad of ['constructor.constructor("x")()', '__proto__ > 1', 'PRICE; 1', 'this > 1']) expect(read(bad).error).toBeTruthy();
    expect(inWords('PRICE > 100')).toMatch(/Price above 100/);
  });
  it('and every ready-made panel only use values that exist', () => {
    for (const layout of READY_LAYOUTS) for (const panel of layout.panels) { expect(PANELS[panel.type], panel.type).toBeTruthy(); expect(panel.x + panel.w).toBeLessThanOrEqual(24); }
    for (const layout of READY_LAYOUTS) expect(new Set(layout.panels.map(panel => panel.id)).size).toBe(layout.panels.length);
    expect(FIELDS.size).toBeGreaterThan(50);
  });
});
describe('exports', () => {
  it('quote text and never let a cell start a spreadsheet formula', () => {
    const columns = [{ id: 'a', label: 'Name', get: row => row.name }, { id: 'b', label: 'Price', get: row => row.price }];
    const text = toCsv(columns, [{ name: '=HYPERLINK("x")', price: -1.5 }, { name: 'A, "B"', price: null }]);
    expect(text).not.toMatch(/(^|,|\n)"?=/); expect(text).toContain('-1.5'); expect(text).toContain('"A, ""B"""');
  });
});
describe('goals', () => {
  const today = '2026-12-23', goal = { target: 120_000, until: '2027-12-23', saved: 0, monthly: 10_000, stepUp: 0, rate: 0, inflation: 0 };
  it('count whole months, and money without growth simply adds up', () => {
    expect([monthsUntil(today, '2027-12-22'), monthsUntil(today, '2027-12-23'), monthsUntil(today, '2020-01-01')]).toEqual([11, 12, 0]);
    expect(planGoal(goal, today)).toMatchObject({ months: 12, needed: 120_000, have: 120_000, gap: 0, share: 1, enough: 10_000 });
  });
  it('grow every month, step up once a year, and need more as prices rise', () => {
    const grown = planGoal({ ...goal, rate: 12 }, today); expect(grown.have).toBeCloseTo(10_000 * (1.01 ** 12 - 1) / 0.01, 4); expect(planGoal({ ...goal, monthly: grown.enough, rate: 12 }, today).gap).toBeCloseTo(0, 4);
    const two = { ...goal, until: '2028-12-23' }; expect(planGoal({ ...two, stepUp: 10 }, today).have).toBeCloseTo(120_000 + 132_000, 4); expect(planGoal({ ...two, inflation: 10 }, today).needed).toBeCloseTo(145_200, 4);
    const path = pathOfGoal({ ...two, stepUp: 10 }, today); expect(path.map(point => [point.time, Math.round(point.value)])).toEqual([['2026-12-23', 0], ['2027-12-23', 120_000], ['2028-12-23', 252_000]]); expect(pathOfNeed({ ...two, inflation: 10 }, today).at(-1).value).toBeCloseTo(145_200, 4);
  });
  it('show what a transfer cost against the rate of its day', () => {
    expect(transferCost({ sent: 98, fee: 2, received: 23_520 }, 240)).toEqual({ own: 240, all: 235.2, lost: 480, share: 0.02 }); expect(transferCost({ sent: 0, received: 1 }, 240)).toBeNull();
  });
});
describe('a portfolio', () => {
  const holding = patch => ({ key: 'x', mix: 'Stocks', qty: 10, price: 100, prev: 100, paid: 800, feed: { keys: [], times: 1 }, ...patch });
  const quotes = { A: { ltp: 110, prev: 100 }, B: { ltp: 2, prev: 1 }, C: { ltp: 5 } };
  it('follows live prices, leaves out what has none, and never invents a day\'s move', () => {
    const rows = liveHoldings([holding({ feed: { keys: ['A'], times: 1 } }), holding({ mix: 'Gold', qty: 1, paid: 100, feed: { keys: ['A', 'B'], times: 0.5 } }), holding({ price: null, prev: null }), holding({ mix: 'Cash', price: 90, prev: null, paid: null })], key => quotes[key]);
    expect(rows.map(row => row.value)).toEqual([1100, 110, null, 900]); expect(rows.map(row => row.gain)).toEqual([300, 10, null, null]); expect(rows[2].move).toBeNull(); expect(rows[3].move).toBeNull(); expect(rows[0].move).toBeCloseTo(10, 6); expect(rows.reduce((all, row) => all + (row.weight ?? 0), 0)).toBeCloseTo(100, 6);
    expect(totalsOf(rows)).toMatchObject({ value: 2110, paid: 900, gain: 310 }); expect(mixOf(rows, { Gold: 20, Debt: 5 }).map(row => [row.name, Math.round(row.share), row.target])).toEqual([['Stocks', 52, 0], ['Cash', 43, 0], ['Gold', 5, 20], ['Debt', 0, 5]]);
  });
  it('is brought to its target by selling, or only by where new money goes', () => {
    const mix = [{ name: 'Stocks', value: 700, target: 50 }, { name: 'Gold', value: 100, target: 30 }, { name: 'Cash', value: 200, target: 20 }];
    expect(rebalance(mix).map(row => row.move)).toEqual([-200, 200, 0]); const spread = rebalance(mix, 100, true).map(row => row.move); expect(spread[0]).toBe(0); expect(spread[0] + spread[1] + spread[2]).toBeCloseTo(100, 6); expect(spread[1]).toBeGreaterThan(spread[2]);
  });
  it('sells the oldest units first when it looks for a loss', () => {
    const lot = (gain, long, account = 'Main') => ({ key: 'K', symbol: 'K', account, qty: 1, gain, long });
    expect(lossesToUse([lot(50, true), lot(-80, false), lot(200, false), lot(-10, true, 'Other'), lot(5, true, 'Third')]).map(row => [row.account, row.qty, row.short, row.long, row.loss, row.all])).toEqual([['Main', 2, -80, 50, -30, false], ['Other', 1, 0, -10, -10, true]]);
  });
});
describe('chart data', () => {
  const day = (date, o, h, l, c, v = 10) => ({ day: Number(date.replaceAll('-', '')), o, h, l, c, v });
  it('groups days into weeks that start on Monday, and into months', () => {
    const rows = [day('2026-11-30', 1, 5, 1, 4), day('2026-12-01', 4, 9, 3, 8), day('2026-12-07', 8, 8, 2, 3)];
    expect(barsOf(rows, 'W')).toEqual([{ time: '2026-11-30', open: 1, high: 9, low: 1, close: 8, volume: 20 }, { time: '2026-12-07', open: 8, high: 8, low: 2, close: 3, volume: 10 }]);
    expect(barsOf(rows, 'M').map(bar => bar.time)).toEqual(['2026-11-01', '2026-12-01']);
  });
  it('puts a new price into the last bar, starts the next bar, and ignores an old price', () => {
    const minute = Date.parse('2026-12-22T09:15:00+05:30') / 60_000, [last] = barsOf([{ t: minute, o: 100, h: 101, l: 99, c: 100, v: 5 }], '5');
    expect(withPrice(last, { ltp: 105, t: (minute + 3) * 60_000 }, '5')).toMatchObject({ time: last.time, open: 100, high: 105, close: 105 });
    expect(withPrice(last, { ltp: 98, t: (minute + 6) * 60_000 }, '5')).toMatchObject({ time: last.time + 300, open: 98, close: 98 });
    expect(withPrice(last, { ltp: 98, t: (minute - 60) * 60_000 }, '5')).toBeNull(); expect(withPrice(last, { ltp: 98 }, '5')).toBeNull();
    // An hour bar starts at 09:15, not on the clock hour.
    expect(withPrice(last, { ltp: 98, t: (minute + 61) * 60_000 }, '60').time).toBe(last.time + 3_600);
  });
  it('starts the average price again each day, and leaves it out where nothing trades', () => {
    const bar = (time, price, volume) => ({ time, open: price, high: price, low: price, close: price, volume });
    expect(vwap([bar(0, 100, 1), bar(60, 200, 3), bar(86_400, 50, 2)])).toEqual([100, 175, 50]);
    expect(studiesOf([bar(0, 100, 0), bar(60, 101, 0)], ['vwap'], '1')).toEqual([]);
  });
});
