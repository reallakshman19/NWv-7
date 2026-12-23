// @vitest-environment jsdom
/** Addresses, words, charts and the provider box. No network: frames never load in this test. */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exchangeState } from './refresh/exchangeClock.js';
import { mapOldMarketAddress, marketSPath, marketSSearch, parseMarketSAddress, MARKET_S_TABS } from './registry.js';
import { thin, ticksFor } from './ui/chartMath.js';
import { MarketSContext } from './ui/context.js';
import { directionOf, formatChange, formatDay, formatNumber, formatWhen, isLive } from './ui/format.js';
import { cleanList } from './ui/lists.js';
import { summarizeStatus } from './ui/statusText.js';
import { createSlots, isSlow, setWidgetsAllowed } from './ui/widgetState.js';
import { WidgetBox } from './ui/WidgetBox.jsx';
import { bseSymbol, plenitude, tradingView, trendlyne } from './data/widgets.js';

const NOW = Date.parse('2026-12-22T10:05:00Z'); // 15:35 IST

describe('addresses', () => {
  it('every tab and sub-tab survives a round trip', () => {
    for (const tab of MARKET_S_TABS) for (const sub of tab.subs.length ? tab.subs : [null]) {
      const target = { tab: tab.id, sub: sub?.id ?? null, key: 'M&M', status: false };
      expect(parseMarketSAddress(marketSSearch(target))).toEqual(target);
    }
  });
  it('unknown parts open the first tab', () => {
    expect(parseMarketSAddress('?tab=nope&sub=x')).toEqual({ tab: 'today', sub: null, key: null, status: false });
    expect(parseMarketSAddress('?tab=funds&sub=x').sub).toBe('mine');
  });
  it.each([
    ['', '/market-s'], ['?view=overview', '/market-s'], ['?view=whatever', '/market-s'], ['?view=indices', '/market-s?tab=indices'],
    ['?view=equity', '/market-s?tab=stocks'], ['?view=equity&key=NSE:INFY', '/market-s?tab=stocks&sub=research&key=INFY'],
    ['?view=funds&key=122639', '/market-s?tab=funds&sub=find&key=122639'], ['?view=funds&key=%3Cscript%3E', '/market-s?tab=funds'],
    ['?view=currency-macro&pair=USD/INR', '/market-s?tab=currency'], ['?view=ipo-events', '/market-s?tab=news&sub=ipo'],
    ['?view=lab', '/market-s?tab=portfolio&sub=calculators'], ['?view=portfolio', '/market-s?tab=portfolio'],
    ['?view=health', '/market-s?status=1'], ['?view=reports', '/settings?section=market-records'], ['?view=catalog', '/settings?section=market-records'],
  ])('old address %s goes to %s', (old, target) => expect(mapOldMarketAddress(old)).toBe(target));
  it('a key keeps the first sub-tab in the address', () => {
    expect(marketSPath({ tab: 'stocks', sub: 'list' })).toBe('/market-s?tab=stocks');
  });
});

describe('words and numbers', () => {
  it('writes numbers the Indian way, with a sign on changes', () => {
    expect(formatNumber(1234567.8)).toBe('12,34,568');
    expect(formatNumber(92.5)).toBe('92.50');
    expect(formatNumber(null)).toBe('–');
    expect(formatChange(0.0123)).toBe('+1.2%');
    expect(formatChange(-0.0123)).toBe('−1.2%');
    expect(formatChange(0.0001)).toBe('0.0%');
    expect([0.02, -0.02, 0].map(value => directionOf(value))).toEqual(['up', 'down', 'flat']);
  });
  it('shows India time, and the day when it is not today', () => {
    expect(formatWhen(NOW, NOW)).toBe('15:35');
    expect(formatWhen(NOW - 86_400_000, NOW)).toBe('21 Dec, 15:35');
    expect(formatDay('2025-12-21', NOW)).toBe('21 Dec 2025');
    expect(isLive(NOW - 60_000, NOW)).toBe(true);
    expect(isLive(NOW - 180_000, NOW)).toBe(false);
  });
  it('the bottom line names only what is late', () => {
    const snapshot = {
      sources: { gold: { label: 'Gold API', item: 'metal:XAU', okAt: NOW - 1000, failedAt: 0 }, fx: { label: 'FX', item: 'rates', okAt: 0, failedAt: NOW - 500 } },
      items: { rates: { value: {}, okAt: NOW - 33 * 60_000, failures: 2 }, 'metal:XAU': { value: {}, okAt: NOW, failures: 0 } },
    };
    expect(summarizeStatus(snapshot, {}, NOW).text).toBe('1 of 2 sources OK. Currency: showing 15:02.');
    expect(summarizeStatus({ sources: {}, items: { rates: {} } }, {}, NOW).text).toBe('Getting the first answers.');
    expect(summarizeStatus({ sources: {}, items: {} }, {}, NOW).text).toBe('No live figures on this page.');
  });
  it('kept lists drop unknown entries and never come back empty', () => {
    expect(cleanList('pairs', ['OMR/INR', 'OMR/INR', 'XXX/INR', 'INR/INR'])).toEqual(['OMR/INR']);
    expect(cleanList('pairs', []).length).toBeGreaterThan(0);
    expect(cleanList('indices', 'broken').length).toBeGreaterThan(0);
  });
});

describe('exchange clock', () => {
  const newYork = ['America/New_York', 570, 960];
  it('knows open, before opening and weekends', () => {
    expect(exchangeState(...newYork, Date.parse('2026-12-22T15:00:00Z')).open).toBe(true);
    expect(exchangeState(...newYork, Date.parse('2026-12-22T14:00:00Z')).text).toMatch(/^opens /);
    expect(exchangeState(...newYork, Date.parse('2026-12-26T15:00:00Z')).text).toMatch(/^closed, opens Mon/);
  });
});

describe('charts', () => {
  const points = Array.from({ length: 5000 }, (_, index) => ({ date: new Date(index * 86_400_000).toISOString().slice(0, 10), value: index === 2500 ? 999 : index % 7 }));
  it('thinning keeps the ends, the order and the peak', () => {
    const out = thin(points, 400);
    expect(out.length).toBeLessThanOrEqual(402);
    expect([out[0], out.at(-1)]).toEqual([points[0], points.at(-1)]);
    expect(out.some(point => point.value === 999)).toBe(true);
    expect(out.every((point, index) => !index || point.date > out[index - 1].date)).toBe(true);
  });
  it('axis marks are round and inside the range', () => {
    expect(ticksFor(97, 131)).toEqual([100, 120]);
    for (const [low, high] of [[0.1, 0.13], [88, 93], [12_000, 98_000], [5, 5]]) {
      for (const tick of ticksFor(low, high)) expect(tick >= low - 1e-9 && tick <= high + 1e-9).toBe(true);
    }
  });
});

describe('provider boxes', () => {
  it('only allowed addresses can be built', () => {
    expect(plenitude('indices', { list: 'nifty-50' }, 'dark', 300).src).toMatch(/^https:\/\/www\.plenitude\.co\.in\/embed\/indices\?/);
    expect(() => trendlyne('other', 'INFY')).toThrow();
    expect(trendlyne('qvt', 'M&M').src).toContain('/M%26M/');
    expect(bseSymbol('BAJAJ-AUTO')).toBe('BSE:BAJAJ_AUTO');
  });
  it('gives slots to boxes near the screen first', () => {
    const slots = createSlots(() => 2), on = {};
    for (const id of ['a', 'b', 'c']) slots.add(id, value => { on[id] = value; });
    for (const id of ['a', 'b', 'c']) slots.move(id, true);
    expect(on).toEqual({ a: false, b: true, c: true });
    slots.move('c', false);
    expect(on).toEqual({ a: true, b: true, c: false });
    slots.remove('a');
    expect(on.c).toBe(true);
  });

  describe('on the page', () => {
    let near;
    beforeEach(() => {
      vi.useFakeTimers({ now: NOW });
      globalThis.IntersectionObserver = class {
        constructor(tell) { near = value => act(() => tell([{ isIntersecting: value }])); }
        observe() {} disconnect() {}
      };
    });
    afterEach(() => { cleanup(); vi.useRealTimers(); act(() => setWidgetsAllowed(true)); localStorage.clear(); });
    const first = plenitude('indices', { list: 'nifty-50' }, 'light', 300), second = tradingView('single-quote', { symbol: 'BSE:SENSEX' }, 'light', 200);
    const show = () => render(<MarketSContext.Provider value={{ now: NOW, refreshCount: 0 }}><WidgetBox title="NIFTY" sources={[first, second]} /></MarketSContext.Provider>);
    const frame = () => document.querySelector('iframe');

    it('loads only near the screen, then takes the next source when the first does not draw', () => {
      show();
      expect(frame()).toBeNull();
      near(true);
      expect(frame().src).toBe(first.src);
      expect(frame().getAttribute('referrerpolicy')).toBe('no-referrer');
      act(() => { fireEvent.load(frame()); });
      act(() => vi.advanceTimersByTime(12_500));
      expect(frame().src).toBe(second.src);
    });
    it('accepts the first source once it says it has drawn, and takes its height', () => {
      show();
      near(true);
      const source = frame().contentWindow;
      act(() => window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.plenitude.co.in', source, data: { source: 'plenitude-embed', type: 'resize', height: 412 } })));
      act(() => vi.advanceTimersByTime(13_000));
      expect(frame().src).toBe(first.src);
      expect(frame().getAttribute('aria-hidden')).toBeNull();
      expect(document.querySelector('.ms-frames').style.height).toBe('412px');
    });
    const frames = () => [...document.querySelectorAll('iframe')], sources = () => frames().map(item => item.src);
    const visible = () => frames().filter(item => !item.hasAttribute('data-waiting')).map(item => item.src);
    const draw = item => act(() => window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.plenitude.co.in', source: item.contentWindow, data: { source: 'plenitude-embed', type: 'resize', height: 412 } })));
    const pass = ms => act(() => vi.advanceTimersByTime(ms));
    it('starts the second source after 3 seconds, shows it, and still lets the first one take over', () => {
      show(); near(true);
      pass(2_900); expect(sources()).toEqual([first.src]);
      pass(200); expect(sources()).toEqual([first.src, second.src]); expect(visible()).toEqual([]);
      const kept = frames();
      act(() => { fireEvent.load(frames()[1]); }); pass(1);
      expect(visible()).toEqual([second.src]); expect(frames()).toEqual(kept);
      expect(screen.getByText(/Plenitude is still loading/)).toBeTruthy();
      pass(4_000); draw(frames()[0]); pass(1);
      expect(sources()).toEqual([first.src]); expect(frames()[0]).toBe(kept[0]); expect(visible()).toEqual([first.src]);
      expect(isSlow(first.sourceId)).toBe(false);
    });
    it('keeps the second source when the first never draws, says why, and starts both at once next time', () => {
      show(); near(true); act(() => { fireEvent.load(frames()[0]); }); pass(3_100);
      const kept = frames()[1]; act(() => { fireEvent.load(kept); }); pass(10_000);
      expect(frames()).toEqual([kept]); expect(visible()).toEqual([second.src]); expect(screen.getByText(/because Plenitude did not answer/)).toBeTruthy();
      expect(isSlow(first.sourceId)).toBe(true);
      cleanup(); show(); near(true); pass(1);
      expect(sources()).toEqual([first.src, second.src]); expect(document.querySelector('.ms-frames').style.getPropertyValue('--ms-phone')).toBe('200px');
      draw(frames()[0]); pass(1);
      expect(visible()).toEqual([first.src]); expect(isSlow(first.sourceId)).toBe(false);
    });
    it('reloads one box alone, and keeps its picture until the new one is there', () => {
      show(); near(true); draw(frames()[0]); pass(1);
      const old = frames()[0]; fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
      expect(frames()).toHaveLength(2); act(() => { fireEvent.load(frames()[1]); }); expect(old.hasAttribute('data-waiting')).toBe(false);
      pass(4_000); expect(sources()).toEqual([first.src, first.src]);
      pass(9_000); expect(frames()).toEqual([old]); expect(screen.getByText(/loaded \d/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Try another source' }));
      expect(sources()).toEqual([first.src, second.src]); act(() => { fireEvent.load(frames()[1]); }); pass(1_600);
      expect(sources()).toEqual([second.src]); expect(screen.queryByText(/did not answer/)).toBeNull();
    });
    it('waits for a slow source, and shows its figures when they come after 20 seconds', () => {
      render(<MarketSContext.Provider value={{ now: NOW, refreshCount: 0 }}><WidgetBox title="SENSEX" sources={[second]} /></MarketSContext.Provider>);
      near(true); expect(screen.getByRole('button', { name: 'Reload' }).disabled).toBe(true);
      pass(20_000); expect(sources()).toEqual([second.src]); expect(screen.getByText('Still loading from TradingView')).toBeTruthy(); expect(screen.getByRole('button', { name: 'Reload' }).disabled).toBe(false);
      act(() => { fireEvent.load(frames()[0]); }); pass(1);
      expect(visible()).toEqual([second.src]); expect(screen.queryByText(/loading/i)).toBeNull();
      cleanup(); show(); near(true); pass(20_000); draw(frames()[0]); pass(1);
      expect(visible()).toEqual([first.src]); expect(isSlow(first.sourceId)).toBe(true);
    });
    it('starts a last resort only after the source before it has failed', () => {
      const last = { ...first, title: 'Commodities', lastResort: true };
      render(<MarketSContext.Provider value={{ now: NOW, refreshCount: 0 }}><WidgetBox title="World prices" sources={[second, last]} /></MarketSContext.Provider>);
      near(true); pass(44_000); expect(sources()).toEqual([second.src]); expect(screen.getByText('World prices')).toBeTruthy();
      pass(1_100); expect(sources()).toEqual([first.src]); draw(frames()[0]); pass(1);
      expect(screen.getByText('Commodities')).toBeTruthy(); expect(screen.getByText(/because TradingView did not answer/)).toBeTruthy();
    });
    it('ignores a message from any other page', () => {
      show();
      near(true);
      act(() => window.dispatchEvent(new MessageEvent('message', { origin: 'https://example.com', source: frame().contentWindow, data: { source: 'plenitude-embed', type: 'resize', height: 412 } })));
      act(() => { fireEvent.load(frame()); });
      act(() => vi.advanceTimersByTime(12_500));
      expect(frame().src).toBe(second.src);
    });
    it('shows no box when the reader switched them off', () => {
      act(() => setWidgetsAllowed(false));
      show();
      near(true);
      expect(frame()).toBeNull();
      expect(screen.getByRole('button', { name: 'Try another source' })).toBeTruthy();
    });
  });
});
