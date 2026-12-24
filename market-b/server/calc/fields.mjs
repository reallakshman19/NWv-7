/** Every value a rule, a screen or an own column can use, with its plain name and how to show it. */
import { liveRsi } from './indicators.mjs';

const pct = value => (value === null || value === undefined ? null : value * 100);
const over = (a, b) => (a > 0 && b > 0 ? (a / b - 1) * 100 : null);
const SESSION_MINUTES = 375;

const LIVE = {
  PRICE: ['Price', 'price', x => x.q?.ltp], CHANGE: ['Change today', 'change', x => over(x.q?.ltp, x.q?.prev)],
  OPEN: ['Open', 'price', x => x.q?.o], HIGH: ['Day high', 'price', x => x.q?.h], LOW: ['Day low', 'price', x => x.q?.l], PREV: ['Close before', 'price', x => x.q?.prev],
  GAP: ['Gap at the open', 'change', x => over(x.q?.o, x.q?.prev)],
  VOLUME: ['Volume', 'count', x => x.q?.v], VALUE: ['Traded value, crore', 'number', x => (x.q?.v && (x.q.atp ?? x.q.ltp) ? x.q.v * (x.q.atp ?? x.q.ltp) / 1e7 : null)],
  VOLUME_X: ['Volume against 20-day average', 'times', x => (x.q?.v > 0 && x.s?.vol20 > 0 ? x.q.v / x.s.vol20 : null)],
  VOLUME_PACE: ['Volume against the usual by this time', 'times', x => (x.q?.v > 0 && x.s?.vol20 > 0 && x.elapsed > 0 ? x.q.v / (x.s.vol20 * Math.min(1, x.elapsed / SESSION_MINUTES)) : null)],
  VWAP: ['Average price today (VWAP)', 'price', x => x.q?.atp], FROM_VWAP: ['Distance from VWAP', 'change', x => over(x.q?.ltp, x.q?.atp)],
  OR_HIGH: ['High of the first 15 minutes', 'price', x => x.or?.h], OR_LOW: ['Low of the first 15 minutes', 'price', x => x.or?.l],
  FROM_HIGH: ['Distance from day high', 'change', x => over(x.q?.ltp, x.q?.h)], FROM_LOW: ['Distance from day low', 'change', x => over(x.q?.ltp, x.q?.l)],
  UPPER_LIMIT: ['Upper price band', 'price', x => x.q?.high], LOWER_LIMIT: ['Lower price band', 'price', x => x.q?.low],
  BUYERS: ['Buy orders against sell orders', 'times', x => (x.q?.tbq > 0 && x.q?.tsq > 0 ? x.q.tbq / x.q.tsq : null)],
  OI: ['Open interest', 'count', x => x.q?.oi || null], OI_CHANGE: ['Change in open interest', 'change', x => over(x.q?.oi, x.q?.oiPrev)],
};
const HISTORY = {
  RSI: ['RSI, 14 days', 'number', x => liveRsi(x.s, x.q?.ltp ?? x.s?.pc)], ATR: ['Usual daily range (ATR)', 'price', x => x.s?.atr],
  ATR_PCT: ['Usual daily range, percent', 'percent', x => (x.s?.atr && x.s.pc ? x.s.atr / x.s.pc * 100 : null)],
  SMA20: ['20-day average', 'price', x => x.s?.sma20], SMA50: ['50-day average', 'price', x => x.s?.sma50], SMA200: ['200-day average', 'price', x => x.s?.sma200],
  EMA9: ['9-day EMA', 'price', x => x.s?.ema9], EMA20: ['20-day EMA', 'price', x => x.s?.ema20], EMA50: ['50-day EMA', 'price', x => x.s?.ema50],
  AVG_VOLUME: ['20-day average volume', 'count', x => x.s?.vol20], HIGH20: ['20-day high', 'price', x => x.s?.high20], LOW20: ['20-day low', 'price', x => x.s?.low20],
  HIGH52: ['52-week high', 'price', x => x.s?.high52 ?? x.q?.yh], LOW52: ['52-week low', 'price', x => x.s?.low52 ?? x.q?.yl],
  FROM_52H: ['Distance from 52-week high', 'change', x => over(x.q?.ltp ?? x.s?.pc, x.s?.high52 ?? x.q?.yh)], FROM_52L: ['Distance from 52-week low', 'change', x => over(x.q?.ltp ?? x.s?.pc, x.s?.low52 ?? x.q?.yl)],
  PREV_HIGH: ['High of the day before', 'price', x => x.s?.ph], PREV_LOW: ['Low of the day before', 'price', x => x.s?.pl],
  WEEK: ['1 week', 'change', x => pct(x.s?.week)], MONTH: ['1 month', 'change', x => pct(x.s?.month)], MONTH3: ['3 months', 'change', x => pct(x.s?.month3)], MONTH6: ['6 months', 'change', x => pct(x.s?.month6)],
  YEAR: ['1 year', 'change', x => pct(x.s?.year)], YEAR3: ['3 years, a year', 'change', x => pct(x.s?.year3)], YEAR5: ['5 years, a year', 'change', x => pct(x.s?.year5)],
};
/** Earnings and book value a share stay put between answers, so P/E and P/B follow the price. */
const priceOf = x => x.q?.ltp ?? x.s?.pc ?? null;
const perShare = (x, amount, held) => (x.f?.[amount] > 0 && priceOf(x) > 0 ? priceOf(x) / x.f[amount] : x.f?.[held]);
const COMPANY = {
  PE: ['P/E', 'number', x => perShare(x, 'eps', 'pe')], PB: ['P/B', 'number', x => perShare(x, 'book', 'pb')], PE_MEDIAN: ['P/E, own middle value since 2023', 'number', x => x.f?.peMiddle], PB_MEDIAN: ['P/B, own middle value since 2023', 'number', x => x.f?.pbMiddle],
  DIVIDEND_YIELD: ['Dividends of a year against the price', 'percent', x => (x.f?.dividends > 0 && priceOf(x) > 0 ? x.f.dividends / priceOf(x) * 100 : null)], ROE: ['ROE', 'percent', x => x.f?.roe], ROA: ['ROA', 'percent', x => x.f?.roa], ROCE: ['ROCE', 'percent', x => x.f?.roce], EV_EBITDA: ['EV / EBITDA', 'number', x => x.f?.ev],
  SECTOR_PE: ['P/E of its sector', 'number', x => x.f?.sectorPe], SECTOR_PB: ['P/B of its sector', 'number', x => x.f?.sectorPb], SECTOR_ROCE: ['ROCE of its sector', 'percent', x => x.f?.sectorRoce],
  SALES_GROWTH: ['Sales growth, last year', 'change', x => x.f?.salesGrowth], PROFIT_GROWTH: ['Profit growth, last year', 'change', x => x.f?.profitGrowth],
  SALES_3Y: ['Sales growth, 3 years, a year', 'change', x => x.f?.sales3y], PROFIT_3Y: ['Profit growth, 3 years, a year', 'change', x => x.f?.profit3y],
  LIABILITY_RATIO: ['Liabilities to assets', 'percent', x => x.f?.liabilityRatio], CASH_TO_PROFIT: ['Operating cash to profit', 'percent', x => x.f?.cashToProfit],
  PROMOTERS: ['Promoters hold', 'percent', x => x.f?.promoters], FOREIGN: ['Foreign funds hold', 'percent', x => x.f?.foreign], FOREIGN_CHANGE: ['Foreign holding, change in a year', 'number', x => x.f?.foreignChange], FUNDS_HOLD: ['Mutual funds hold', 'percent', x => x.f?.funds],
};
const ABOUT = { SYMBOL: ['Symbol', 'text', x => x.i?.symbol], SECTOR: ['Sector', 'text', x => x.f?.sector ?? null] };
/** Short headings for tables. Anything not here uses its full name. */
const SHORT = { PRICE: 'Price', CHANGE: 'Chg', OPEN: 'Open', HIGH: 'High', LOW: 'Low', PREV: 'Prev', GAP: 'Gap', VOLUME: 'Volume', VALUE: 'Value Cr', VOLUME_X: 'Vol', VOLUME_PACE: 'Vol pace', VWAP: 'VWAP', FROM_VWAP: 'From VWAP', OR_HIGH: '15m high', OR_LOW: '15m low', FROM_HIGH: 'From high', FROM_LOW: 'From low', UPPER_LIMIT: 'Upper band', LOWER_LIMIT: 'Lower band', BUYERS: 'Buy/sell', OI: 'OI', OI_CHANGE: 'OI chg', RSI: 'RSI', ATR: 'ATR', ATR_PCT: 'ATR %', SMA20: '20d avg', SMA50: '50d avg', SMA200: '200d avg', EMA9: 'EMA 9', EMA20: 'EMA 20', EMA50: 'EMA 50', AVG_VOLUME: 'Avg vol', HIGH20: '20d high', LOW20: '20d low', HIGH52: '52w high', LOW52: '52w low', FROM_52H: 'From 52w high', FROM_52L: 'From 52w low', PREV_HIGH: 'Prev high', PREV_LOW: 'Prev low', WEEK: '1W', MONTH: '1M', MONTH3: '3M', MONTH6: '6M', YEAR: '1Y', YEAR3: '3Y a yr', YEAR5: '5Y a yr', PE_MEDIAN: 'Middle P/E', PB_MEDIAN: 'Middle P/B', DIVIDEND_YIELD: 'Yield', FUNDS_HOLD: 'MF hold', EV_EBITDA: 'EV/EBITDA', SECTOR_PE: 'Sector P/E', SECTOR_PB: 'Sector P/B', SECTOR_ROCE: 'Sector ROCE', SALES_GROWTH: 'Sales 1Y', PROFIT_GROWTH: 'Profit 1Y', SALES_3Y: 'Sales 3Y', PROFIT_3Y: 'Profit 3Y', LIABILITY_RATIO: 'Liab/assets', CASH_TO_PROFIT: 'Cash/profit', PROMOTERS: 'Promoters', FOREIGN: 'Foreign', FOREIGN_CHANGE: 'Foreign chg' };
export const GROUPS = Object.freeze({ Today: LIVE, 'Price history': HISTORY, Company: COMPANY, About: ABOUT });
export const FIELDS = new Map(Object.entries(GROUPS).flatMap(([group, items]) => Object.entries(items).map(([name, [label, kind, read]]) => [name, { name, label, short: SHORT[name] ?? label, kind, group, read }])));
export const readerOf = item => name => FIELDS.get(name).read(item) ?? null;
/** What the page needs to build a rule. */
export const fieldList = () => [...FIELDS.values()].map(({ name, label, kind, group }) => ({ name, label, kind, group }));
