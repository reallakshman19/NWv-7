/**
 * A whole made-up trading day: 600 invented shares, indices, futures, option chains, news, and a stream
 * that moves the prices. For looking at the page and testing it in a browser. No figure here is real.
 */
import zlib from 'node:zlib';
import { testMessage } from '../server/live.mjs';

const DAY = 86_400_000, IST = 330 * 60_000, OPEN = 555;
export const NIFTY = 'NSE_INDEX|Nifty 50';
export const START = Date.parse('2026-12-22T06:30:00Z'); // Tuesday 12:00 in India, NSE open
export const SHARED_FILE = `# Lists for the family
[Stocks: Large companies]
RELIANCE, infy
NOTLISTED
[Funds: To compare]
120716 a flexi cap fund
[Scan: Strong and busy]
CHANGE > 2 and VOLUME_X > 2
[Screen: Broken]
{"rule":"constructor.constructor(1)"}
[Layout: Two charts]
{"panels":[{"type":"chart","x":0,"y":0,"w":12,"h":14},{"type":"prices","x":12,"y":0,"w":99,"h":14,"title":"<b>x</b>","list":"their-list"}]}
`;
const EXPIRIES = ['2026-12-29', '2027-01-05', '2027-01-28'].map(date => Date.parse(date + 'T18:29:59Z'));
const NAMES = [['RELIANCE', 'Reliance Industries', 1200, 'INE002A01018'], ['INFY', 'Infosys', 1700, 'INE009A01021'], ['HDFCBANK', 'HDFC Bank', 1000, 'INE040A01034'], ['SBIN', 'State Bank of India', 800, 'INE062A01020'], ['TCS', 'Tata Consultancy Services', 3300, 'INE467B01029']];

/** The same symbol always gives the same numbers. */
const seedOf = text => { let hash = 2166136261; for (const letter of String(text)) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619); return hash >>> 0; };
const noise = (seed, step) => { let value = Math.imul(seed ^ step, 2654435761); value ^= value >>> 15; value = Math.imul(value, 2246822519); return ((value ^ (value >>> 13)) >>> 0) / 2 ** 32; };
const round = value => Math.round(value * 20) / 20;
const dateOf = at => new Date(at + IST).toISOString().slice(0, 10);

const letters = number => String.fromCharCode(65 + number % 26, 65 + Math.floor(number / 26) % 26, 65 + (number * 7) % 26);
const shares = [...NAMES.map(([symbol, name, price, isin]) => ({ symbol, name, price, isin })), ...Array.from({ length: 595 }, (_, index) => ({ symbol: 'ZZ' + letters(index) + index, name: `Sample Company ${index}`, price: 20 + noise(seedOf('p' + index), 1) * 3000, isin: 'INE' + String(index).padStart(3, '0') + 'Z01010' }))]
  .map(row => ({ ...row, key: 'NSE_EQ|' + row.isin }));
const indices = [['Nifty 50', 'NIFTY', 24000], ['Nifty Bank', 'BANKNIFTY', 60000], ['India VIX', 'INDIA VIX', 13], ['Nifty IT', 'NIFTY IT', 32000], ['Nifty Next 50', 'NIFTY NEXT 50', 70000]].map(([name, symbol, price]) => ({ key: 'NSE_INDEX|' + name, name, symbol, price }));
/** Small firms, and what trades beside the shares: gold bonds, trusts, a government bond and a company's bond. */
const small = Array.from({ length: 14 }, (_, index) => ({ symbol: 'QSM' + letters(index), name: `Small Firm ${letters(index)}`, price: 40 + index * 9, isin: `INE9${String(index).padStart(3, '0')}S01011`, type: index % 3 ? 'SM' : 'ST' })).map(row => ({ ...row, key: 'NSE_EQ|' + row.isin }));
const papers = [['SGBMAR99X', '2.50%GOLDBONDS2099SR-X', 9800, 'IN0099000011', 'GB'], ['SGBDEC98I', '2.50%GOLDBONDS2098SR-I', 9750, 'IN0098000012', 'GB'], ['SAMPLEREIT', 'SAMPLE OFFICE PARKS REIT', 390, 'INE8000S1010', 'RR'], ['SAMPLEINV', 'SAMPLE POWER LINES TRUST', 150, 'INE8001S1019', 'IV'], ['742GS2090', 'GOI LOAN 7.42% 2090', 101, 'IN0090000013', 'GS'], ['915SAMPLE', 'SAMPLE FINANCE 9.15%', 1010, 'INE8002S7015', 'N3']].map(([symbol, name, price, isin, type]) => ({ symbol, name, price, isin, type, key: 'NSE_EQ|' + isin }));
const futures = [{ key: 'NSE_FO|1', of: indices[0], lot: 65 }, { key: 'NSE_FO|2', of: indices[1], lot: 30 }, ...shares.slice(0, 40).map((of, index) => ({ key: 'NSE_FO|' + (10 + index), of, lot: 500 }))];
const metals = [['GOLD', 107000, 'MCX_FO|1'], ['SILVER', 122500, 'MCX_FO|2'], ['CRUDEOIL', 7500, 'MCX_FO|3']];
const strikes = Array.from({ length: 41 }, (_, index) => 23000 + index * 50);
const listing = [
  ...[...shares, ...small, ...papers].map(row => ({ segment: 'NSE_EQ', exchange: 'NSE', instrument_type: row.type ?? 'EQ', instrument_key: row.key, trading_symbol: row.symbol, name: row.name, isin: row.isin, lot_size: 1 })),
  ...indices.map(row => ({ segment: 'NSE_INDEX', exchange: 'NSE', instrument_type: 'INDEX', instrument_key: row.key, trading_symbol: row.symbol, name: row.name })),
  ...futures.map(row => ({ segment: 'NSE_FO', name: row.of.symbol, instrument_type: 'FUT', underlying_type: row.of.isin ? 'EQUITY' : 'INDEX', underlying_key: row.of.key, instrument_key: row.key, expiry: EXPIRIES[0], lot_size: row.lot, trading_symbol: `${row.of.symbol} FUT 29 DEC 26` })),
  ...EXPIRIES.flatMap((expiry, round_) => strikes.flatMap(strike => ['CE', 'PE'].map(type => ({ segment: 'NSE_FO', name: 'NIFTY', instrument_type: type, underlying_type: 'INDEX', underlying_key: NIFTY, instrument_key: `NSE_FO|${type}${round_}${strike}`, expiry, strike_price: strike, lot_size: 65, trading_symbol: `NIFTY ${strike} ${type}` })))),
  // The program only trusts a symbol list of a sensible size.
  ...Array.from({ length: 4_500 }, (_, index) => ({ segment: 'NSE_FO', name: 'OLD', instrument_type: 'CE', instrument_key: 'NSE_FO|old' + index, underlying_key: 'x', expiry: 1, strike_price: 1, lot_size: 1, trading_symbol: 'OLD' + index })),
];
const worldPrices = [['GIFT NIFTY', 24050], ['S&P 500', 7300], ['Nikkei 225', 61000], ['Brent crude', 90]];
const worldSymbols = worldPrices.map(([name]) => ({ segment: 'GLOBAL_INDEX', exchange: 'GLOBAL', instrument_type: 'INDEX', instrument_key: 'GLOBAL_INDEX|' + name, trading_symbol: name, name }));
const mcx = metals.map(([name, , key]) => ({ segment: 'MCX_FO', name, instrument_type: 'FUT', underlying_type: 'COM', underlying_key: 'MCX_COM|' + name, instrument_key: key, expiry: EXPIRIES[2], lot_size: 100, trading_symbol: `${name} FUT 28 JAN 27` }));
const SECTORS = ['Power', 'Chemicals', 'Autos', 'Banks', 'Software', 'Pharma', 'Metals', 'Telecom'];
const PERIODS = { yearly: ['Mar 2026', 'Mar 2025', 'Mar 2024', 'Mar 2023'], quarterly: ['Sep 2026', 'Jun 2026', 'Mar 2026', 'Dec 2025'] };
/** What a company reports, in the shapes of the real service. */
function reportOf(isin, part, params) {
  const seed = seedOf(isin), one = (step, low, high) => low + noise(seed, step) * (high - low), grow = one(1, -0.05, 0.3), sales = one(2, 500, 90_000), periods = PERIODS[params.get('time_period')] ?? PERIODS.yearly, scale = params.get('time_period') === 'quarterly' ? 0.25 : 1;
  const back = (value, index, rate = grow) => String(Math.round(value * scale / (1 + rate) ** (index * (scale < 1 ? 0.25 : 1)) * 100) / 100), line = (value, rate) => periods.map((period, index) => ({ period, value: back(value, index, rate), change: '+1.0%' }));
  const profit = sales * one(3, 0.04, 0.2), assets = sales * one(4, 0.8, 2);
  if (part === 'key-ratios') return [['P/E', one(5, 6, 60), one(6, 15, 35), ''], ['P/B', one(7, 0.6, 9), one(8, 1, 5), ''], ['ROA', one(9, 2, 18), 8, '%'], ['ROE', one(10, 5, 32), 15, '%'], ['ROCE', one(11, 5, 42), 16, '%'], ['EV/EBITDA', one(12, 5, 30), 14, '']].map(([name, own, sector, unit]) => ({ name, company_value: own.toFixed(2) + unit, sector_value: sector.toFixed(2) + unit }));
  if (part === 'income-statement') return { type: params.get('type'), units_in: 'crore', income_statement: [['revenue', sales], ['operating_profit', profit * 1.6], ['net_profit', profit]].map(([category, value]) => ({ category, history: line(value, category === 'revenue' ? grow : grow * 1.2) })), full_statement: params.get('fs') ? [{ particular: 'EPS - Basic', history: line(profit / 50) }] : undefined };
  if (part === 'balance-sheet') return { history: periods.map((period, index) => ({ period, total_asset: back(assets, index), total_liability: back(assets * one(13, 0.2, 0.75), index) })), full_statement: [{ particular: 'Current Assets', history: line(assets * 0.4) }, { particular: 'Current Liabilities', history: line(assets * 0.25) }] };
  if (part === 'cash-flow') return { cash_flow: [['operating', profit * one(14, 0.5, 1.5)], ['investing', -profit * 0.6], ['financing', -profit * 0.3]].map(([category, value]) => ({ category, history: line(value) })) };
  if (part === 'share-holdings') { const own = one(15, 30, 70), foreign = one(16, 5, 25); return [['promoters', own], ['fii', foreign], ['mutual_funds', one(17, 3, 12)], ['other_dii', 4], ['retail_and_other', 100 - own - foreign - 12]].map(([category, value]) => ({ category, history: ['Sep 2026', 'Jun 2026', 'Mar 2026', 'Dec 2025'].map((period, index) => ({ period, value: Math.round((value - (category === 'fii' ? index * one(18, -1, 1.5) : 0)) * 100) / 100 })) })); }
  if (part === 'profile') return { company_profile: 'A made-up company for looking at this page. It sells samples.', sector: SECTORS[seed % SECTORS.length], sector_market_cap_inr: { value: 1, unit: 'Cr', formatted: '1,20,000 Cr' } };
  if (part === 'competitors') return shares.slice(1, 6).map(row => ({ instrument_key: row.key, sector: 'Power' }));
  return [];
}
const actionsOf = symbol => { const seed = seedOf(symbol), paid = Math.round(2 + noise(seed, 1) * 20); return [
  { exDate: '2025-08-14', actionType: 'DIVIDEND', purpose: `Dividend - Rs ${paid} Per Share`, adjustmentFactor: 1 }, ...(seed % 3 ? [] : [{ exDate: '2026-02-10', actionType: 'BONUS', purpose: 'Bonus 1:1', adjustmentFactor: 0.5 }]),
  { exDate: '2026-08-14', actionType: 'DIVIDEND', purpose: `Dividend - Rs ${paid / 2} Per Share`, adjustmentFactor: 1 }, ...(seed % 4 ? [] : [{ exDate: '2026-12-29', actionType: 'DIVIDEND', purpose: `Interim Dividend - Rs ${paid / 4} Per Share`, adjustmentFactor: 1 }]),
]; };

// 1,300 funds, four ways to hold each. Only the first category gets asked for its past.
const FUND_KINDS = [['Flexi Cap Fund', 'Equity Scheme - Flexi Cap Fund'], ['Flexi Cap Fund', 'Equity Schemes - Flexi Cap Fund'], ['Small Cap Fund', 'Equity Scheme - Small Cap Fund'], ['Liquid Fund', 'Debt Scheme - Liquid Fund'], ['Nifty 50 Index Fund', 'Index Funds - Equity Funds'], ['Arbitrage Fund', 'Hybrid Schemes - Arbitrage Fund'], ['Gold ETF', 'Exchange Traded Funds (ETFs) - Gold ETF']];
const HOLD = ['Direct Plan - Growth', 'Regular Plan - Growth', 'Direct Plan - IDCW', 'Regular Plan - IDCW'];
const fundList = Array.from({ length: 1_300 }, (_, index) => { const [kind, category] = FUND_KINDS[index < 24 ? index % 2 : 2 + index % (FUND_KINDS.length - 2)], house = 'House ' + letters(index).slice(0, 2) + (index > 675 ? 'B' : ''); return HOLD.map((way, way_) => ({ schemeCode: index === 4 && way_ === 0 ? 120716 : 100_001 + index * 4 + way_, schemeName: `${house} ${kind} - ${way}`, fundHouse: house + ' Mutual Fund', schemeCategory: category, isinGrowth: null })); }).flat();
// Two of them carry the numbers printed in the made-up statement. The second is known only by its dividend number.
fundList[0].isinGrowth = 'INF123A01AB7'; fundList[2].isinDivReinvestment = 'INF123A01CD3';
const fundOf = new Map(fundList.map(row => [row.schemeCode, row]));
/** Newest first. About one in four funds is younger than three years. */
function navsOf(code, most = Infinity) {
  const seed = seedOf('fund' + Math.floor((code - 100_001) / 4)), length = Math.min(most, noise(seed, 1) < 0.25 ? 500 : 2_200), drift = (noise(seed, 2) * 0.18 + (code % 4 === 1 ? 0.01 : 0)) / 248, rows = [];
  for (let at = Date.parse('2026-12-21T00:00:00Z'), nav = 20 + noise(seed, 3) * 150, count = 0; count < length; at -= DAY) {
    if ([0, 6].includes(new Date(at).getUTCDay())) continue;
    rows.push({ date: new Date(at).toISOString().slice(0, 10).split('-').reverse().join('-'), nav: nav.toFixed(4) });
    nav /= 1 + drift + (noise(seed, count + 50) - 0.5) * 0.018; count += 1;
  }
  return rows;
}
const ISSUES = {
  open: [['sample-a', 'Sample Issue A', 'regular', '2026-12-21', '2026-12-23', 100, 110, '12.04'], ['sample-b', 'Sample Issue B', 'sme', '2026-12-21', '2026-12-22', 200, 210, '0.91']],
  upcoming: [['sample-c', 'Sample Issue C', 'regular', '2026-12-28', '2026-12-30', 300, 320, null]], closed: [], listed: [['sample-d', 'Sample Issue D', 'regular', '2026-12-02', '2026-12-04', 90, 95, '33.10']],
};
const issueRow = ([id, name, type, start, end, low, high, bids], status) => ({ id, symbol: id.toUpperCase(), name, status, issue_type: type, issue_size: '1200', industry: 'Samples', minimum_price: low, maximum_price: high, bidding_start_date: start, bidding_end_date: end, total_subscription: bids });
const priceBase = new Map([...shares, ...small, ...papers, ...indices].map(row => [row.key, row.price]).concat(futures.map(row => [row.key, row.of.price * 1.002]), metals.map(([, price, key]) => [key, price]), worldPrices.map(([name, price]) => ['GLOBAL_INDEX|' + name, price])));

/** AMFI's file: kinds and fund houses on lines of their own. */
const amfiFile = () => ['Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date', ...fundList.flatMap(row => ['', `Open Ended Schemes(${row.schemeCategory})`, ' ', row.fundHouse, '', [row.schemeCode, row.isinGrowth ?? '-', row.isinDivReinvestment ?? '-', row.schemeName + ' at AMFI', '', '', navsOf(row.schemeCode, 1)[0].nav, '21-Dec-2026'].join(';')]), '999999;-;-;A fund that closed long ago;;;10.0000;02-Jan-2018', '999998;-;-;A fund without a value;;;N.A.;21-Dec-2026'].join('\r\n');
export function madeUpMarket({ token, now }) {
  const closes = new Map();
  /** Daily closes that end at the base price yesterday. */
  function days(key) {
    if (closes.has(key)) return closes.get(key);
    const seed = seedOf(key), base = priceBase.get(key) ?? 100, rows = [];
    let price = base;
    for (let at = Date.parse('2026-12-21T00:00:00Z'), count = 0; count < 700; at -= DAY) {
      if ([0, 6].includes(new Date(at).getUTCDay())) continue;
      const move = (noise(seed, count) - 0.49) * 0.03, open = price / (1 + move);
      rows.push([new Date(at).toISOString().slice(0, 10) + 'T00:00:00+05:30', round(open), round(Math.max(open, price) * (1 + noise(seed, count + 9e5) * 0.008)), round(Math.min(open, price) * (1 - noise(seed, count + 8e5) * 0.008)), round(price), key.includes('INDEX') ? 0 : Math.round(2e5 + noise(seed, count + 7e5) * 8e5), 0]);
      price = open; count += 1;
    }
    closes.set(key, rows);
    return rows;
  }
  /** The price at a minute of today: a slow drift with some noise, from yesterday's close. */
  function priceAt(key, minute) {
    const seed = seedOf(key), base = priceBase.get(key) ?? 100, strength = (noise(seed, 5) - 0.52) * (noise(seed, 6) > 0.95 ? 0.2 : 0.05), share = (minute - OPEN) / 375;
    return round(base * (1 + strength * Math.sqrt(Math.max(0, share)) + Math.sin(minute / 9 + seed % 7) * 0.0015 + (noise(seed, minute) - 0.5) * 0.0012));
  }
  const minuteNow = () => Math.floor((now() + IST) % DAY / 60_000);
  const minuteBars = (key, date, until, size = 1) => {
    const bars = [], seed = seedOf(key + date), midnight = Date.parse(date + 'T00:00:00+05:30');
    for (let start = OPEN; start <= until; start += size) {
      const inside = Array.from({ length: Math.min(size, until - start + 1) }, (_, index) => priceAt(key, start + index));
      const at = new Date(midnight + start * 60_000 + IST).toISOString().slice(0, 19) + '+05:30';
      bars.push([at, inside[0], round(Math.max(...inside) * 1.0006), round(Math.min(...inside) * 0.9994), inside.at(-1), key.includes('INDEX') ? 0 : Math.round((1000 + noise(seed, start) * 4000) * size), 0]);
    }
    return bars.reverse();
  };
  function today(key) {
    const until = Math.min(930, minuteNow()), inside = [];
    for (let minute = OPEN; minute <= until; minute += 3) inside.push(priceAt(key, minute));
    const last = priceAt(key, until), busy = noise(seedOf(key), 6) > 0.95 ? 6 : 0.5;
    return { o: inside[0], h: Math.max(last, ...inside), l: Math.min(last, ...inside), ltp: last, prev: days(key)[0][4], v: key.includes('INDEX') ? 0 : Math.round(5e5 * busy * (0.5 + noise(seedOf(key), 7))), atp: key.includes('INDEX') ? 0 : round(inside.reduce((a, b) => a + b, 0) / inside.length) };
  }
  const depthOf = (key, ltp) => ({ buy: [1, 2, 3, 4, 5].map(step => ({ price: round(ltp - step * 0.05), quantity: 100 + Math.floor(noise(seedOf(key), step) * 900) })), sell: [1, 2, 3, 4, 5].map(step => ({ price: round(ltp + step * 0.05), quantity: 100 + Math.floor(noise(seedOf(key), step + 50) * 900) })) });
  function quote(key) {
    const day = today(key), isFuture = key.includes('_FO'), index = key.includes('INDEX'), none = Array(5).fill({ price: 0, quantity: 0 }), nothing = { buy: none, sell: none };
    return { instrument_token: key, last_price: day.ltp, prev_close_price: day.prev, ohlc: { open: day.o, high: day.h, low: day.l }, volume: day.v, average_price: day.atp, last_trade_time: String(now()), total_buy_quantity: index ? 0 : 120_000, total_sell_quantity: index ? 0 : 90_000, depth: index ? nothing : depthOf(key, day.ltp), lower_circuit_limit: index ? 0 : round(day.prev * 0.9), upper_circuit_limit: index ? 0 : round(day.prev * 1.1), ...(isFuture ? { oi: 2e6 + seedOf(key) % 1e7, previous_oi: 2e6 + seedOf(key) % 9e6 } : {}) };
  }
  function chain(expiry) {
    const spot = today(NIFTY).ltp, left = Math.max(0.5, (Date.parse(expiry) - now()) / DAY), spread = spot * 0.12 * Math.sqrt(left / 365);
    const option = (strike, type) => {
      const inside = Math.max(0, type === 'CE' ? spot - strike : strike - spot), away = Math.abs(spot - strike) / spread, ltp = round(inside + spread * 0.4 * Math.exp(-away * away / 2)), seed = seedOf(type + strike + expiry);
      const delta = 1 / (1 + Math.exp((strike - spot) / spread * 1.7));
      return { instrument_key: `NSE_FO|${type}0${strike}`, market_data: { ltp, close_price: round(ltp * (0.8 + noise(seed, 1) * 0.5)), volume: Math.round(noise(seed, 2) * 1e7), oi: Math.round((0.3 + noise(seed, 3)) * 1.5e7 * Math.exp(-away * away / 9)), prev_oi: Math.round((0.3 + noise(seed, 4)) * 1.2e7 * Math.exp(-away * away / 9)), bid_price: round(ltp * 0.995), ask_price: round(ltp * 1.005) },
        option_greeks: { iv: 11 + away * 0.8, delta: type === 'CE' ? delta : delta - 1, theta: -8 * Math.exp(-away * away / 2), gamma: 0.0009 * Math.exp(-away * away / 2), vega: 12 * Math.exp(-away * away / 2), pop: 40 } };
    };
    return strikes.map(strike => ({ strike_price: strike, underlying_spot_price: spot, call_options: option(strike, 'CE'), put_options: option(strike, 'PE') }));
  }
  /** A row as NSE's own service writes it. */
  const nseRow = (row, time) => { const day = today(row.key); return { symbol: row.symbol, series: row.type ?? 'EQ', lastTradedPrice: day.ltp, preClosePrice: day.prev, openPrice: day.o, highPrice: day.h, lowPrice: day.l, volume: day.v, value: day.v * day.atp / 1e7, fiftyTwoWeekHigh: round(row.price * 1.3), fiftyTwoWeekLow: round(row.price * 0.7), latestTimestamp: time }; };
  /** Three months of daily prices as they were traded: before a bonus they are twice as high. */
  function tradedDays(symbol, endDate) {
    const row = [...shares, ...small, ...papers].find(item => item.symbol === symbol); if (!row) return { error: 'Symbol not found: ' + symbol };
    const to = endDate ?? '2026-12-21', from = new Date(Date.parse(to + 'T00:00:00Z') - 92 * DAY).toISOString().slice(0, 10), bonus = actionsOf(symbol).find(action => action.adjustmentFactor < 1)?.exDate;
    if (from < '2024-12-23') return { error: 'No data in this range' };
    return { symbol, data: days(row.key).filter(([date]) => date.slice(0, 10) >= from && date.slice(0, 10) <= to).map(([date, o, h, l, c, v]) => { const times = bonus && date.slice(0, 10) < bonus ? 2 : 1; return { symbol, date: date.slice(0, 10), open: o * times, high: h * times, low: l * times, close: c * times, volume: v / times }; }).reverse() };
  }
  const story = (key, index) => ({ heading: `Sample story ${index + 1} about ${shares.find(row => row.key === key)?.name ?? 'the market'}`, article_link: `https://news.example/${encodeURIComponent(key)}/${index}`, published_time: now() - (index * 50 + 5) * 60_000, summary: '', thumbnail: '' });

  const asked = [], phone = [], fault = { reply: null };
  const json = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json', ...headers } });
  const good = data => json({ status: 'success', data });
  async function fetchImpl(address, options = {}) {
    const url = new URL(address), { hostname, pathname, searchParams } = url;
    asked.push(hostname + pathname);
    const broken = fault.reply?.(url);
    // Like a real answer, it leaves the program a moment for everything else.
    await new Promise(resolve => { setImmediate(resolve); });
    if (broken) return broken;
    if (hostname === 'assets.upstox.com') return new Response(zlib.gzipSync(JSON.stringify(pathname.endsWith('/NSE.json.gz') ? listing : pathname.endsWith('/MCX.json.gz') ? mcx : pathname.endsWith('/global.json.gz') ? worldSymbols : [])));
    if (hostname === 'api.upstox.com') {
      const history = /^\/v3\/historical-candle\/(?!intraday)([^/]+)\/(days|minutes)\/(\d+)\/([\d-]+)\/([\d-]+)$/.exec(pathname);
      if (history) {
        const [, name, unit, size, to, from] = history, key = decodeURIComponent(name), rows = days(key).filter(row => row[0].slice(0, 10) >= from && row[0].slice(0, 10) <= to);
        return good({ candles: unit === 'days' ? rows : rows.flatMap(row => minuteBars(key, row[0].slice(0, 10), 929, Number(size))) });
      }
      const intraday = /^\/v3\/historical-candle\/intraday\/([^/]+)\/(days|minutes)\/(\d+)$/.exec(pathname);
      if (intraday) {
        const key = decodeURIComponent(intraday[1]), day = today(key), date = dateOf(now());
        return good({ candles: intraday[2] === 'days' ? [[date + 'T00:00:00+05:30', day.o, day.h, day.l, day.ltp, day.v, 0]] : minuteBars(key, date, Math.min(929, minuteNow()), Number(intraday[3])) });
      }
      if (options.headers?.Authorization !== 'Bearer ' + token) return json({ status: 'error', errors: [{ message: 'Invalid token used to access API' }] }, 401);
      if (pathname === '/v3/market-quote/quotes') return good(Object.fromEntries(searchParams.get('instrument_key').split(',').filter(key => priceBase.has(key)).map(key => [key, quote(key)])));
      if (pathname === '/v2/option/chain') return good(searchParams.get('instrument_key') === NIFTY ? chain(searchParams.get('expiry_date')) : []);
      if (pathname === '/v2/market/pcr') return good({ insights: Array.from({ length: 14 }, (_, index) => ({ time: `${String(9 + Math.floor((15 + index * 15) / 60)).padStart(2, '0')}:${String((15 + index * 15) % 60).padStart(2, '0')}`, pcr: 0.8 + Math.sin(index / 3 + (searchParams.get('date').endsWith('21') ? 1 : 0)) / 8, spot_price: 24000 })) });
      if (/^\/v2\/market\/(fii|dii)$/.test(pathname)) return good({ [searchParams.get('data_type')]: Array.from({ length: 20 }, (_, index) => ({ time_stamp: START - (index + 1) * DAY, buy_amount: 12000 + index * 10, sell_amount: pathname.endsWith('fii') ? 14100 : 9600 })) });
      if (pathname === '/v2/market/holidays') return good([{ date: '2026-12-25', description: 'Christmas', holiday_type: 'TRADING_HOLIDAY', closed_exchanges: ['NSE', 'BSE', 'NFO'] }]);
      if (pathname === '/v2/ipos') return json({ status: 'success', data: (ISSUES[searchParams.get('status')] ?? []).map(row => issueRow(row, searchParams.get('status'))), meta_data: { page: { total_pages: 1 } } });
      if (pathname.startsWith('/v2/ipos/')) { const [status, row] = Object.entries(ISSUES).flatMap(([name, rows]) => rows.map(item => [name, item])).find(([, item]) => pathname.endsWith('/' + item[0])); return good({ ...issueRow(row, status), face_value: 10, lot_size: 100, minimum_quantity: 100, cut_off_price: row[6], ...(status === 'listed' ? { listing_price: 121.5, listing_exchange: 'NSE' } : {}), rhp_url: 'https://news.example/offer.pdf', timeline: { application_start_date: row[3], application_end_date: row[4], allotment_date: '2026-12-26', listing_date: '2026-12-31' } }); }
      const report = /^\/v2\/fundamentals\/(\w+)\/([\w-]+)$/.exec(pathname);
      if (report) return good(reportOf(report[1], report[2], searchParams));
      if (pathname === '/v2/news') return good(Object.fromEntries(searchParams.get('instrument_keys').split(',').map(key => [key, [0, 1, 2].map(index => story(key, index))])));
      if (pathname === '/v3/feed/market-data-feed/authorize') return good({ authorized_redirect_uri: 'wss://stream.upstox.com/made-up' });
      return good({ exchange: 'NSE', status: 'NORMAL_OPEN' });
    }
    if (hostname === 'portal.amfiindia.com') return new Response(amfiFile());
    if (hostname === 'raw.githubusercontent.com') return new Response(SHARED_FILE);
    if (hostname === 'api.mfapi.in') {
      if (pathname === '/mf/latest') return json(fundList.map(row => ({ ...row, nav: navsOf(row.schemeCode, 1)[0].nav, date: '21-12-2026' })));
      const code = Number(pathname.split('/')[2]), row = fundOf.get(code);
      return row ? json({ meta: { scheme_code: code, scheme_name: row.schemeName, fund_house: row.fundHouse, scheme_category: row.schemeCategory, isin_growth: null }, data: navsOf(code), status: 'SUCCESS' }) : json({}, 404);
    }
    if (hostname === 'mcp.nseindia.in') {
      const message = JSON.parse(options.body);
      if (message.method === 'initialize') return json({ jsonrpc: '2.0', id: 1, result: {} }, 200, { 'Mcp-Session-Id': 'made-up' });
      if (message.method !== 'tools/call') return new Response('', { status: 202 });
      const { name, arguments: input } = message.params, time = new Date(now() + IST).toISOString().slice(0, 19).replace('T', ' ');
      const reply = {
        cm_get_equity_stocks: () => ({ stocks: shares.filter(row => row.symbol.startsWith(input.symbolFilter)).slice(0, 500).map(row => nseRow(row, time)) }),
        cm_get_sme_stocks: () => ({ stocks: small.filter(row => row.symbol.startsWith(input.symbolFilter)).map(row => nseRow(row, time)) }),
        cm_get_bond_stocks: () => ({ stocks: papers.filter(row => row.symbol.startsWith(input.symbolFilter)).map(row => nseRow(row, time)) }),
        cm_get_stock_quote: () => { const row = [...papers, ...shares].find(item => item.symbol === input.symbol); return row ? { stock: nseRow(row, time) } : { error: `Symbol '${input.symbol}' not found` }; },
        cm_get_closing_bell: () => ({ nseTimestamp: `${time.slice(11, 16) >= '15:40' ? '22' : '21'}-Dec-2026 15:40:00`, final: true, marketCap: { lakhCrore: 123.4, current: true }, turnover: { equityCashCrore: 56_789 } }),
        get_stock_history: () => tradedDays(input.symbol, input.endDate),
        cm_get_live_indices: () => ({ indices: { broad: indices.map(row => { const day = today(row.key); return { indexName: row.name.toUpperCase(), last: day.ltp, previousClose: day.prev, open: day.o, high: day.h, low: day.l, timeVal: `22-Dec-2026 ${time.slice(11, 16)}` }; }) } }),
        get_index_snapshot: () => ({ date: input.date, indices: [{ indexName: 'Nifty 50', date: input.date, close: 24000, pe: 21, pb: 3.2, divYield: 1.3 }] }),
        get_index_history: () => ({ from_date: '2025-12-22', to_date: '2026-12-21', data: input.endDate ? [] : days('NSE_INDEX|' + input.indexName).slice(0, 250).map((row, index) => ({ indexName: input.indexName, date: row[0].slice(0, 10), close: row[4], pe: Math.round((21 + Math.sin(index / 30 + seedOf(input.indexName) % 5) * 3) * 100) / 100, pb: Math.round((3.2 + Math.sin(index / 30) * 0.4) * 100) / 100, divYield: 1.3 })) }),
        get_corporate_actions: () => ({ symbol: input.symbol, from: input.fromDate, to: input.toDate, actions: actionsOf(decodeURIComponent(input.symbol)) }),
        get_market_breadth: () => ({ date: input.date, advances: 250, declines: 340, unchanged: 10 }),
      }[name]?.() ?? { error: 'nothing here' };
      return json({ jsonrpc: '2.0', id: 2, result: { content: [{ type: 'text', text: JSON.stringify(reply) }] } });
    }
    if (hostname === 'ntfy.sh') { phone.push(JSON.parse(options.body)); return json({ id: 'made-up' }); }
    throw new Error('The page tried to reach ' + hostname);
  }

  /** The live stream: every half second, new prices for whatever is being followed. */
  const sockets = new Set();
  class Socket {
    constructor() {
      this.readyState = 0; this.keys = new Set(); sockets.add(this);
      setTimeout(() => { this.readyState = 1; this.onopen?.(); this.push([...this.keys]); }, 20);
      this.timer = setInterval(() => this.push([...this.keys].filter(() => Math.random() < 0.4)), 500);
    }
    send(bytes) { const { method, data } = JSON.parse(bytes.toString()); for (const key of data.instrumentKeys) { if (method === 'unsub') this.keys.delete(key); else this.keys.add(key); } this.push(data.instrumentKeys); }
    push(keys) {
      if (this.readyState !== 1 || !keys.length) return;
      const at = now(), feeds = {};
      for (const key of keys) {
        if (!priceBase.has(key)) continue;
        const day = today(key), ltp = round(day.ltp * (1 + (Math.random() - 0.5) * 0.0004)), book = depthOf(key, ltp);
        const ltpc = { ltp, ltt: Math.round(at), ltq: 1, cp: day.prev }, marketOHLC = { ohlc: [{ interval: '1d', open: day.o, high: Math.max(day.h, ltp), low: Math.min(day.l, ltp), close: ltp, vol: day.v, ts: START }] };
        feeds[key] = { fullFeed: key.includes('INDEX') ? { indexFF: { ltpc, marketOHLC } } : { marketFF: { ltpc, marketOHLC, atp: day.atp, vtt: day.v, tbq: 120_000, tsq: 90_000, marketLevel: { bidAskQuote: book.buy.map((row, index) => ({ bidQ: row.quantity, bidP: row.price, askQ: book.sell[index].quantity, askP: book.sell[index].price })) } } } };
      }
      this.onmessage?.({ data: testMessage({ type: 1, feeds, currentTs: Math.round(at) }) });
    }
    close() { this.readyState = 3; clearInterval(this.timer); sockets.delete(this); this.onclose?.(); }
  }
  const dropStream = () => { for (const socket of [...sockets]) socket.close(); };

  /** Currency, metals and coins, in the shape the real module gives them. */
  const makeWorld = ({ store, onChange }) => {
    const dates = Array.from({ length: 30 }, (_, index) => new Date(Date.parse('2026-12-22T00:00:00Z') - (29 - index) * DAY).toISOString().slice(0, 10)).filter(date => ![0, 6].includes(new Date(date).getUTCDay()));
    const series = (rate, wave) => dates.map((_, index) => rate * (1 + Math.sin(index / 4) * wave));
    const values = { rates: { base: 'USD', dates, rates: { USD: series(1, 0), INR: series(92.5, 0.004), OMR: series(0.3845, 0), EUR: series(0.9, 0.005), AED: series(3.6725, 0) } }, 'metal:XAU': { symbol: 'XAU', usd: 3600, at: START }, 'metal:XAG': { symbol: 'XAG', usd: 41.2, at: START }, daystart: { date: '2026-12-22', usd: { XAU: 3630, XAG: 41.8 } }, crypto: { at: START, coins: { BTC: { usd: 45000, change: 0.001 }, ETH: { usd: 2900, change: -0.004 } } }, policy: { IN: { percent: 6, date: '2026-12-18' }, US: { percent: 4, date: '2026-12-18' } }, inflation: { percent: 4, year: 2025 }, growth: { percent: 6.5, year: 2025 } };
    // Rates since 1999, so the converter and the long charts have a past.
    const past = []; for (let at = Date.parse('1999-01-04T00:00:00Z'); at < START; at += DAY) if (![0, 6].includes(new Date(at).getUTCDay())) past.push(at);
    const long = { INR: 43, OMR: 0.3845, EUR: 0.9, AED: 3.6725, GBP: 0.62, XAU: 1 / 290 }, end = { INR: 92.5, OMR: 0.3845, EUR: 0.9, AED: 3.6725, GBP: 0.78, XAU: 1 / 3600 };
    return {
      start() {
        for (let index = 0; index < 12; index += 1) store.run('INSERT INTO news VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING', 'sample-' + index, START - index * 35 * 60_000, `Sample market headline number ${index + 1}, long enough to need a second line in a narrow panel`, 'https://news.example/' + index, 'Sample News', 'markets', '');
        store.run('INSERT INTO news VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING', 'official-1', START - 3 * DAY, 'Consumer prices, November', 'https://news.example/prices', 'Statistics', 'economy,official', '');
        for (const [code, first] of Object.entries(long)) store.putSeries('usd:' + code, past.map((at, index) => [Number(new Date(at).toISOString().slice(0, 10).replaceAll('-', '')), first * (end[code] / first) ** (index / past.length) * (1 + (['OMR', 'AED'].includes(code) ? 0 : Math.sin(index / 90) * 0.02))]));
        for (const id of ['rates', 'daystart', 'metal:XAU', 'metal:XAG', 'crypto']) onChange(id);
      },
      stop() {}, read: id => ({ value: values[id] ?? null, okAt: START, sourceLabel: 'Sample source', failures: 0 }), sourcesOf: () => [{ id: 'sample', label: 'Sample source' }, { id: 'second', label: 'Second sample' }], value: id => values[id] ?? null, refresh() {}, loadLongHistory: async () => '0 days',
    };
  };
  return { fetchImpl, WebSocketImpl: Socket, makeWorld, dropStream, asked, phone, fault, shares, small, papers, quote };
}
