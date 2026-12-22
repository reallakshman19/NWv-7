/** Every value a rule, a screen or an own column can use, with its plain name and how to show it. */
import { liveRsi } from './indicators.mjs';

const pct = value => (value === null || value === undefined ? null : value * 100);
const over = (a, b) => (a > 0 && b > 0 ? (a / b - 1) * 100 : null);
const SESSION_MINUTES = 375;

const LIVE = {
  PRICE: ['Price', 'price', x => x.q?.ltp], CHANGE: ['Change today', 'percent', x => over(x.q?.ltp, x.q?.prev)],
  OPEN: ['Open', 'price', x => x.q?.o], HIGH: ['Day high', 'price', x => x.q?.h], LOW: ['Day low', 'price', x => x.q?.l], PREV: ['Close before', 'price', x => x.q?.prev],
  GAP: ['Gap at the open', 'percent', x => over(x.q?.o, x.q?.prev)],
  VOLUME: ['Volume', 'count', x => x.q?.v], VALUE: ['Traded value, crore', 'number', x => (x.q?.v && (x.q.atp ?? x.q.ltp) ? x.q.v * (x.q.atp ?? x.q.ltp) / 1e7 : null)],
  VOLUME_X: ['Volume against 20-day average', 'times', x => (x.q?.v > 0 && x.s?.vol20 > 0 ? x.q.v / x.s.vol20 : null)],
  VOLUME_PACE: ['Volume against the usual by this time', 'times', x => (x.q?.v > 0 && x.s?.vol20 > 0 && x.elapsed > 0 ? x.q.v / (x.s.vol20 * Math.min(1, x.elapsed / SESSION_MINUTES)) : null)],
  VWAP: ['Average price today (VWAP)', 'price', x => x.q?.atp], FROM_VWAP: ['Distance from VWAP', 'percent', x => over(x.q?.ltp, x.q?.atp)],
  OR_HIGH: ['High of the first 15 minutes', 'price', x => x.or?.h], OR_LOW: ['Low of the first 15 minutes', 'price', x => x.or?.l],
  FROM_HIGH: ['Distance from day high', 'percent', x => over(x.q?.ltp, x.q?.h)], FROM_LOW: ['Distance from day low', 'percent', x => over(x.q?.ltp, x.q?.l)],
  UPPER_LIMIT: ['Upper price band', 'price', x => x.q?.high], LOWER_LIMIT: ['Lower price band', 'price', x => x.q?.low],
  BUYERS: ['Buy orders against sell orders', 'times', x => (x.q?.tbq > 0 && x.q?.tsq > 0 ? x.q.tbq / x.q.tsq : null)],
  OI: ['Open interest', 'count', x => x.q?.oi || null], OI_CHANGE: ['Change in open interest', 'percent', x => over(x.q?.oi, x.q?.oiPrev)],
};
const HISTORY = {
  RSI: ['RSI, 14 days', 'number', x => liveRsi(x.s, x.q?.ltp ?? x.s?.pc)], ATR: ['Usual daily range (ATR)', 'price', x => x.s?.atr],
  ATR_PCT: ['Usual daily range, percent', 'percent', x => (x.s?.atr && x.s.pc ? x.s.atr / x.s.pc * 100 : null)],
  SMA20: ['20-day average', 'price', x => x.s?.sma20], SMA50: ['50-day average', 'price', x => x.s?.sma50], SMA200: ['200-day average', 'price', x => x.s?.sma200],
  EMA9: ['9-day EMA', 'price', x => x.s?.ema9], EMA20: ['20-day EMA', 'price', x => x.s?.ema20], EMA50: ['50-day EMA', 'price', x => x.s?.ema50],
  AVG_VOLUME: ['20-day average volume', 'count', x => x.s?.vol20], HIGH20: ['20-day high', 'price', x => x.s?.high20], LOW20: ['20-day low', 'price', x => x.s?.low20],
  HIGH52: ['52-week high', 'price', x => x.s?.high52 ?? x.q?.yh], LOW52: ['52-week low', 'price', x => x.s?.low52 ?? x.q?.yl],
  FROM_52H: ['Distance from 52-week high', 'percent', x => over(x.q?.ltp ?? x.s?.pc, x.s?.high52 ?? x.q?.yh)], FROM_52L: ['Distance from 52-week low', 'percent', x => over(x.q?.ltp ?? x.s?.pc, x.s?.low52 ?? x.q?.yl)],
  PREV_HIGH: ['High of the day before', 'price', x => x.s?.ph], PREV_LOW: ['Low of the day before', 'price', x => x.s?.pl],
  WEEK: ['1 week', 'percent', x => pct(x.s?.week)], MONTH: ['1 month', 'percent', x => pct(x.s?.month)], MONTH3: ['3 months', 'percent', x => pct(x.s?.month3)], MONTH6: ['6 months', 'percent', x => pct(x.s?.month6)],
  YEAR: ['1 year', 'percent', x => pct(x.s?.year)], YEAR3: ['3 years, a year', 'percent', x => pct(x.s?.year3)], YEAR5: ['5 years, a year', 'percent', x => pct(x.s?.year5)],
};
const COMPANY = {
  PE: ['P/E', 'number', x => x.f?.pe], PB: ['P/B', 'number', x => x.f?.pb], ROE: ['ROE', 'percent', x => x.f?.roe], ROA: ['ROA', 'percent', x => x.f?.roa], ROCE: ['ROCE', 'percent', x => x.f?.roce], EV_EBITDA: ['EV / EBITDA', 'number', x => x.f?.ev],
  SECTOR_PE: ['P/E of its sector', 'number', x => x.f?.sectorPe], SECTOR_ROCE: ['ROCE of its sector', 'percent', x => x.f?.sectorRoce],
  SALES_GROWTH: ['Sales growth, last year', 'percent', x => x.f?.salesGrowth], PROFIT_GROWTH: ['Profit growth, last year', 'percent', x => x.f?.profitGrowth],
  SALES_3Y: ['Sales growth, 3 years, a year', 'percent', x => x.f?.sales3y], PROFIT_3Y: ['Profit growth, 3 years, a year', 'percent', x => x.f?.profit3y],
  LIABILITY_RATIO: ['Liabilities to assets', 'percent', x => x.f?.liabilityRatio], CASH_TO_PROFIT: ['Operating cash to profit', 'percent', x => x.f?.cashToProfit],
  PROMOTERS: ['Promoters hold', 'percent', x => x.f?.promoters], FOREIGN: ['Foreign funds hold', 'percent', x => x.f?.foreign], FOREIGN_CHANGE: ['Foreign holding, change in a year', 'number', x => x.f?.foreignChange],
};
const ABOUT = { SYMBOL: ['Symbol', 'text', x => x.i?.symbol], SECTOR: ['Sector', 'text', x => x.f?.sector ?? null] };
export const GROUPS = Object.freeze({ Today: LIVE, 'Price history': HISTORY, Company: COMPANY, About: ABOUT });
export const FIELDS = new Map(Object.entries(GROUPS).flatMap(([group, items]) => Object.entries(items).map(([name, [label, kind, read]]) => [name, { name, label, kind, group, read }])));
export const readerOf = item => name => FIELDS.get(name).read(item) ?? null;
/** What the page needs to build a rule. */
export const fieldList = () => [...FIELDS.values()].map(({ name, label, kind, group }) => ({ name, label, kind, group }));
