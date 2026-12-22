// Every price in this file is made up.
import { describe, expect, it } from 'vitest';
import { parseBinance, parseCoinbase } from './crypto.js';
import { bisAsOf, parseBisRates, parseWorldBank } from './economy.js';
import { checkFund, findFunds, parseCaptnemo, parseDirectory, parseFundSearch, parseMfapi, shortFundName, summarizeFund } from './funds.js';
import { checkMetal, metalChange, metalIn, parseCurrencyApiMetal, parseDayStart, parseGoldApi } from './metals.js';
import { cleanTitle, joinStories, parseConvertedFeed, parseFeedr, parseSections } from './news.js';
import { checkRates, pairView, parseCurrencyApi, parseErApi, parseFrankfurter, ratesAgree } from './rates.js';
import { DoubtfulValue } from '../refresh/engine.js';
import { describeItem } from '../refresh/sourcePlan.js';

const row = (date, quote, rate) => ({ date, base: 'USD', quote, rate });
const rates = parseFrankfurter([
  row('2026-12-18', 'INR', 90), row('2026-12-18', 'OMR', 0.3845), row('2026-12-18', 'EUR', 0.9),
  row('2026-12-19', 'INR', 99), row('2026-12-19', 'OMR', 0.3845),
  row('2026-12-21', 'INR', 91), row('2026-12-21', 'OMR', 0.3845), row('2026-12-21', 'EUR', 0.91), row('2026-12-21', 'XAU', 0.00025),
]);

describe('currency', () => {
  it('works out any pair, its change since the last weekday and its range', () => {
    const view = pairView(rates, 'USD/INR');
    expect(view).toMatchObject({ rate: 91, date: '2026-12-21', low: 90, high: 91, dates: ['2026-12-18', '2026-12-21'] });
    expect(view.change).toBeCloseTo(1 / 90, 9);
    expect(pairView(rates, 'OMR/INR').rate).toBeCloseTo(91 / 0.3845, 9);
    expect(pairView(rates, 'EUR/INR').rate).toBeCloseTo(100, 9);
    expect(pairView(rates, 'GBP/INR')).toBeNull();
  });
  it('fallback sources add their day to the history already held', () => {
    const next = parseErApi({ result: 'success', base_code: 'USD', time_last_update_unix: Date.parse('2026-12-22T00:02:00Z') / 1000, rates: { INR: 92, OMR: 0.3845 } }, rates);
    expect(pairView(next, 'USD/INR')).toMatchObject({ rate: 92, date: '2026-12-22', points: [90, 91, 92] });
    expect(parseCurrencyApi({ date: '2026-12-22', usd: { inr: 92, omr: 0.3845, xau: 0.00025 } }, null).dates).toEqual(['2026-12-22']);
  });
  it('refuses broken replies and impossible rates', () => {
    expect(() => parseFrankfurter([])).toThrow();
    expect(() => parseFrankfurter([row('2026-13-45', 'INR', 90)])).toThrow();
    expect(() => parseFrankfurter([row('2026-12-21', 'INR', 90)])).toThrow('OMR');
    expect(() => parseErApi({ result: 'error' }, null)).toThrow();
    const make = (inr, omr = 0.3845, date = '2026-12-22') => parseCurrencyApi({ date, usd: { inr, omr } }, null);
    expect(() => checkRates(make(9))).toThrow('impossible');
    expect(() => checkRates(make(91, 0.5))).toThrow('impossible');
    expect(() => checkRates(make(120), { held: rates })).toThrow(DoubtfulValue);
    expect(() => checkRates(make(92), { held: rates })).not.toThrow();
    expect(ratesAgree(make(91), make(92))).toBe(true);
    expect(ratesAgree(make(91), make(95))).toBe(false);
  });
});

describe('metals', () => {
  const at = Date.parse('2026-12-22T10:00:00Z');
  const gold = parseGoldApi({ symbol: 'XAU', currency: 'USD', price: 3110.34768, updatedAt: '2026-12-22T10:00:00Z' }, 'XAU');
  it('converts to rupees and rials by weight and purity', () => {
    expect(metalIn(gold, rates, 'USD', 10)).toBeCloseTo(1000, 9);
    expect(metalIn(gold, rates, 'INR')).toBeCloseTo(100 * 91, 6);
    expect(metalIn(gold, rates, 'INR', 1, 22 / 24)).toBeCloseTo(100 * 91 * 22 / 24, 6);
    expect(metalIn({ symbol: 'HG', usd: 4.5359237, at }, rates, 'USD')).toBeCloseTo(10, 6);
    expect(metalIn(gold, null, 'INR')).toBeNull();
  });
  it('measures the change from the start of the same day only', () => {
    const start = parseDayStart({ date: '2026-12-22', usd: { xau: 1 / 3000 } });
    expect(metalChange(gold, start)).toBeCloseTo(3110.34768 / 3000 - 1, 9);
    expect(metalChange(gold, { ...start, date: '2026-12-21' })).toBeNull();
    expect(metalChange(gold, null)).toBeNull();
  });
  it('checks the live price against the daily one', () => {
    const peek = () => rates; // daily gold is 4,000
    expect(() => checkMetal({ symbol: 'XAU', usd: 4100, at }, { peek })).not.toThrow();
    expect(() => checkMetal({ symbol: 'XAU', usd: 3000, at }, { peek })).toThrow(DoubtfulValue);
    expect(() => checkMetal({ symbol: 'XAU', usd: 5, at }, { peek })).toThrow('impossible');
    expect(() => parseGoldApi({ symbol: 'XAG', currency: 'USD', price: 5, updatedAt: '2026-12-22T10:00:00Z' }, 'XAU')).toThrow();
    expect(() => parseCurrencyApiMetal({ date: '2026-12-22', usd: {} }, 'XAU')).toThrow();
  });
});

describe('crypto and economy', () => {
  it('reads both crypto sources', () => {
    expect(parseBinance([{ symbol: 'BTCUSDT', lastPrice: '50000', priceChangePercent: '1.5', closeTime: 5 }, { symbol: 'ZZZUSDT', lastPrice: '1' }]))
      .toEqual({ coins: { BTC: { usd: 50000, change: 0.015 } }, at: 5 });
    expect(parseCoinbase({ data: { currency: 'USD', rates: { BTC: '0.00002' } } }, 7)).toEqual({ coins: { BTC: { usd: expect.closeTo(50000, 6), change: null } }, at: 7 });
    expect(() => parseBinance({})).toThrow();
    expect(() => parseCoinbase({ data: { currency: 'EUR', rates: {} } }, 7)).toThrow();
  });
  it('reads policy rates from a table with commas inside quotes', () => {
    const text = 'FREQ,REF_AREA,TITLE,TIME_PERIOD,OBS_VALUE\nD,IN,"Rates, India",2026-12-18,6.1\nD,US,x,2026-12-19,4.1\n';
    expect(parseBisRates(text)).toEqual({ IN: { percent: 6.1, date: '2026-12-18' }, US: { percent: 4.1, date: '2026-12-19' } });
    expect(bisAsOf(parseBisRates(text))).toBe(Date.parse('2026-12-19'));
    expect(() => parseBisRates('<html>')).toThrow();
  });
  it('skips years without a figure', () => {
    const reply = [{}, [{ countryiso3code: 'IND', date: '2026', value: null }, { countryiso3code: 'IND', date: '2025', value: 3.5 }]];
    expect(parseWorldBank(reply)).toEqual({ percent: 3.5, year: 2025 });
    expect(() => parseWorldBank([{}, null])).toThrow();
  });
});

describe('funds', () => {
  const days = Array.from({ length: 1200 }, (_, index) => new Date(Date.parse('2026-12-21') - index * 86_400_000).toISOString().slice(0, 10));
  const payload = {
    meta: { scheme_code: 100001, scheme_name: 'Sample Fund - Direct Plan - Growth', fund_house: 'Sample House', scheme_category: 'Equity Scheme - Flexi Cap Fund', isin_growth: 'INF000000001' },
    data: days.map((day, index) => ({ date: day.split('-').reverse().join('-'), nav: String((200 * 0.9995 ** index).toFixed(5)) })),
  };
  it('summarises NAV, changes and trend', () => {
    const fund = summarizeFund(parseMfapi(payload, '100001'));
    expect(fund).toMatchObject({ code: '100001', category: 'Flexi Cap Fund', isin: 'INF000000001', nav: 200, date: '2026-12-21' });
    expect(fund.day).toBeCloseTo(1 / 0.9995 - 1, 4);
    expect(fund.year).toBeGreaterThan(0.19);
    expect(fund.year3).toBeCloseTo(fund.year, 1);
    expect(fund.trend).toHaveLength(22);
    expect(fund.history).toBeUndefined();
  });
  it('refuses a different fund, an empty history and an impossible NAV', () => {
    expect(() => parseMfapi(payload, '100002')).toThrow('different fund');
    expect(() => parseMfapi({ ...payload, data: [] }, '100001')).toThrow('no NAV');
    expect(() => checkFund({ nav: 50, date: '2026-12-21' }, { held: { nav: 200, date: '2026-12-18' } })).toThrow('jumped');
  });
  it('the second source needs the same ISIN', () => {
    const held = { code: '100001', isin: 'INF000000001', name: 'Sample' };
    expect(parseCaptnemo({ ISIN: 'INF000000001', nav: 12, date: '2026-12-18', historical_nav: [['2026-12-17', 11]] }, held).history).toHaveLength(2);
    expect(() => parseCaptnemo({ ISIN: 'INF000000002', nav: 12, date: '2026-12-18' }, held)).toThrow();
  });
  it('the full list keeps live schemes only, and search looks at whole words', () => {
    const row = (schemeCode, schemeName, date = '21-12-2026') => ({ schemeCode, schemeName, fundHouse: 'Sample House Mutual Fund', date, nav: '10' });
    const list = parseDirectory([
      row(100001, 'Sample Flexi Cap Fund - Regular Plan - Growth'), row(100002, 'Sample Flexi Cap Fund - Direct Plan - IDCW'),
      row(100003, 'Sample Flexi Cap Fund -  Direct Plan - Growth', '18-12-2026'), row(100004, 'Sample Flexi Cap Fund - Series 1', '29-05-2008'),
      ...Array.from({ length: 1000 }, (_, index) => row(200000 + index, `Filler ${index}`)), row(100005, 'No date', null),
    ]);
    expect(list).toHaveLength(1003);
    expect(list[0].house).toBe('Sample House');
    expect(findFunds(list, 'flexi  cap').map(found => found.code)).toEqual(['100003', '100001', '100002']);
    expect(findFunds(list, 'sample house flex dir').map(found => found.code)).toEqual(['100003', '100002']);
    expect(findFunds(list, 'lexi')).toEqual([]);
    expect(findFunds(list, '  ')).toEqual([]);
    expect(() => parseDirectory([row(1, 'short list')])).toThrow();
  });
  it('search rows and short names', () => {
    expect(parseFundSearch([{ schemeCode: 100001, schemeName: 'A  B' }, { schemeCode: 'x', schemeName: 'bad' }])).toEqual([{ code: '100001', name: 'A B' }]);
    expect(shortFundName('Sample Flexi Cap Fund - Direct Plan - Growth')).toBe('Sample Flexi Cap Fund, direct, growth');
  });
});

describe('news', () => {
  const now = Date.parse('2026-12-22T10:00:00Z');
  const feed = (items, options) => parseConvertedFeed({ status: 'ok', items }, { now, ...options });
  const item = (title, link, pubDate = '2026-12-22 09:00:00') => ({ title, link, pubDate });
  it('keeps plain text, the publisher and the right time', () => {
    const { items } = feed([item('A &amp; B &lt;b&gt;up&lt;/b&gt;', 'https://www.livemint.com/market/a')]);
    expect(items).toEqual([{ title: 'A & B up', url: 'https://www.livemint.com/market/a', at: now - 3_600_000, publisher: 'Mint' }]);
    expect(feed([item('Auction result', 'https://www.rbi.org.in/x', '2026-12-22 15:00:00')], { india: true }).items[0])
      .toMatchObject({ publisher: 'RBI', official: true, at: Date.parse('2026-12-22T09:30:00Z') });
    expect(cleanTitle('34&lt;sup&gt;th&lt;/sup&gt; Meeting')).toBe('34th Meeting');
  });
  it('drops undated, old, future, unsafe and not-permitted stories', () => {
    expect(() => feed([
      item('x', 'https://www.livemint.com/1', 'yesterday'), item('x', 'https://www.livemint.com/2', '2026-12-01 09:00:00'),
      item('x', 'https://www.livemint.com/3', '2026-12-23 09:00:00'), item('x', 'javascript:alert(1)'), item('x', 'https://www.cnbctv18.com/4'),
    ])).toThrow('no recent stories');
    expect(() => parseConvertedFeed({ status: 'error', message: 'blocked' }, { now })).toThrow('blocked');
  });
  it('reads both converters to the same result', () => {
    const entry = { title: 'A rises', link: 'https://www.livemint.com/market/a', publishedDate: '2026-12-22T09:00:00.000Z', contentSnippet: 'not kept' };
    expect(parseFeedr({ responseStatus: 200, responseData: { feed: { entries: [entry] } } }, { now })).toEqual(feed([item('A rises', entry.link)]));
    expect(() => parseFeedr({ responseStatus: 400, responseDetails: 'no feed' }, { now })).toThrow('no feed');
    expect(() => parseFeedr({ responseStatus: 200, responseData: { feed: { entries: [{ ...entry, publishedDate: undefined }] } } }, { now })).toThrow('no recent');
    // A feed that stopped days ago must not pass because recent stories are still held.
    const stopped = { ...entry, publishedDate: new Date(now - 9 * 86_400_000).toISOString() };
    expect(() => parseFeedr({ responseStatus: 200, responseData: { feed: { entries: [stopped] } } }, { now, held: feed([item('A rises', entry.link)]) })).toThrow('no recent');
  });
  it('adds to the stories already held, newest first', () => {
    const held = feed([item('Old', 'https://www.livemint.com/old', '2026-12-22 07:00:00')]);
    expect(feed([item('New', 'https://www.livemint.com/new')], { held }).items.map(row => row.title)).toEqual(['New', 'Old']);
    expect(parseSections({ sections: { business: [{ title: 'S', url: 'https://www.bbc.co.uk/1', publishedAt: String(now - 1000) }] } }, { now }).items[0].publisher).toBe('BBC');
  });
  it('shows one line per story and hides off-topic items', () => {
    const a = feed([item('RBI keeps repo rate unchanged at policy meeting', 'https://www.livemint.com/a'), item('Bollywood star opens film festival', 'https://www.livemint.com/b')]);
    const b = feed([item('RBI keeps repo rate unchanged, says governor', 'https://www.thehindu.com/a', '2026-12-22 08:00:00')]);
    const { stories, hidden } = joinStories([a, b, null], now);
    expect(hidden).toBe(1);
    expect(stories).toHaveLength(1);
    expect(stories[0]).toMatchObject({ publisher: 'Mint', also: [{ publisher: 'The Hindu' }], topics: ['economy'] });
  });
});

it('every planned item has sources, a date and a next check', () => {
  for (const id of ['rates', 'metal:XAU', 'metal:HG', 'daystart', 'crypto', 'policy', 'inflation', 'growth', 'news:pulse', 'news:official', 'fund:100001', 'fundfull:100001']) {
    const plan = describeItem(id);
    expect(plan.sources.length).toBeGreaterThan(0);
    for (const source of plan.sources) expect(source).toMatchObject({ id: expect.any(String), label: expect.any(String), load: expect.any(Function) });
  }
  for (const id of ['', 'fund:', 'fund:abc', 'fund:../x', 'toString', 'other:1']) expect(describeItem(id)).toBeNull();
});
