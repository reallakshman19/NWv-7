import {portfolioPositionKey} from './listingIdentity.js';
import {markSourceIsVerified,validLocalSourceMark} from './localSourceMark.js';
import { isSourceClock } from '../../contracts/sourceReceipt.js';
import { replayPortfolio } from './portfolioAccounting.js';

// Keep manual marks dated, not live. This is a calendar-day display policy,
// not an exchange calendar or a limit on importing/saving historical marks.
export const CURRENT_MANUAL_MARK_MAX_DAYS = 5;
const DAY = 86_400_000;

export function portfolioMarketDay(now = Date.now()) {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}

const COVERAGE_LABELS = {
  EMPTY: 'No positions yet',
  OUT_OF_RANGE: 'The combined valuation exceeds the supported accounting range.',
  FUTURE_TRADE: 'The ledger includes a future-dated trade.',
  INVALID_LEDGER: 'Ledger invalid',
  MISSING: 'Marks Missing',
  BEFORE_TRADE: 'One or more marks predate the latest trade for that holding.',
  FUTURE_MARK: 'One or more marks are dated in the future.',
  INVALID_MARK: 'One or more marks cannot be valued.',
  UNVERIFIED_SOURCE: 'One or more saved source receipts could not be verified in the local archive.',
  MIXED_DATES: 'Marks use different dates. No portfolio total was calculated.',
  BEFORE_LEDGER: 'The common mark date predates a later ledger trade.',
};

export const POSITION_MARK_LABELS = {
  BEFORE_TRADE: 'Before latest trade',
  FUTURE_MARK: 'Future-dated',
  INVALID_MARK: 'Invalid mark',
  UNVERIFIED_SOURCE: 'Source receipt unverified',
  HISTORICAL: 'Historical mark',
};

/** Keep ledger accounting and saved marks intact; only qualify displayed totals. */
export function describePortfolioValuation(transactions = [], marks = {}, asOfDay = portfolioMarketDay()) {
  const latestByKey = new Map();
  let latestTradeDate = '';
  for (const tx of transactions) {
    if (!isSourceClock(tx.date, 'day')) continue;
    let key=tx.instrumentKey;try{key=portfolioPositionKey(tx);}catch{/* replay flags invalid identity */}
    if (tx.date > (latestByKey.get(key) ?? '')) latestByKey.set(key, tx.date);
    if (tx.date > latestTradeDate) latestTradeDate = tx.date;
  }
  const futureTrade = latestTradeDate > asOfDay;
  const usableMarks = Object.create(null);
  const byKey = new Map();
  for (const [key, mark] of Object.entries(marks)) {
    const date = isSourceClock(mark?.asOfDate, 'day') ? mark.asOfDate : null;
    const price = Number.isFinite(mark?.price) && mark.price > 0 ? mark.price : null;
    let status;
    if (!date || price === null) status = 'INVALID_MARK';
    else if(mark.localSource&&!validLocalSourceMark(mark.localSource,key,price,date,transactions))status='INVALID_MARK';
    else if(!markSourceIsVerified(mark))status='UNVERIFIED_SOURCE';
    else if (date > asOfDay) status = 'FUTURE_MARK';
    else if (date < (latestByKey.get(key) ?? '')) status = 'BEFORE_TRADE';
    else {
      const daysOld = (Date.parse(asOfDay) - Date.parse(date)) / DAY;
      status = daysOld > CURRENT_MANUAL_MARK_MAX_DAYS ? 'HISTORICAL' : 'DATED';
      usableMarks[key] = mark;
    }
    byKey.set(key, { price, date, status });
  }
  const ledger = replayPortfolio(transactions, usableMarks);
  const positions = ledger.positions.map(pos => {
    const mark = byKey.get(pos.positionKey) ?? null;
    // Retain the recorded price and date for review even when the arithmetic
    // refuses the mark (for example, extended market value overflows).
    const markStatus = pos.currentQty === 0 ? null : !mark ? 'MISSING'
      : !pos.hasValuation && ['HISTORICAL', 'DATED'].includes(mark.status) ? 'INVALID_MARK' : mark.status;
    return { ...pos, mark, markStatus };
  });
  const active = positions.filter(pos => pos.currentQty > 0);
  const markDates = new Set(active.filter(pos => pos.hasValuation).map(pos => pos.priceAsOfDate));
  let status;
  if (ledger.hasInvalidLedger) status = 'INVALID_LEDGER';
  else if (futureTrade) status = 'FUTURE_TRADE';
  else if (positions.length === 0) status = 'EMPTY';
  else if (active.length === 0) status = 'LIQUIDATED';
  else if (active.some(pos => !pos.hasValuation)) {
    status = ['BEFORE_TRADE', 'FUTURE_MARK', 'INVALID_MARK', 'UNVERIFIED_SOURCE', 'MISSING']
      .find(code => active.some(pos => pos.markStatus === code)) ?? 'INVALID_MARK';
  } else if (markDates.size !== 1) status = 'MIXED_DATES';
  else if ([...markDates][0] < latestTradeDate) status = 'BEFORE_LEDGER';
  else if (!Number.isSafeInteger(Math.round(ledger.totalCurrentValue * 100))) status = 'OUT_OF_RANGE';
  else if (active.some(pos => pos.markStatus === 'HISTORICAL')) status = 'HISTORICAL';
  else status = 'DATED';

  const current = status === 'DATED' || status === 'LIQUIDATED';
  const date = status === 'DATED' || status === 'HISTORICAL' ? [...markDates][0] : null;
  return {
    ...ledger, positions, usableMarks, futureTrade, date, status,
    valuationStatus: current ? ledger.valuationStatus : ledger.hasInvalidLedger ? 'INVALID' : 'PARTIAL',
    note: status === 'DATED' ? `Manual marks as of ${date} (not live)`
      : status === 'HISTORICAL' ? `Marks older than ${CURRENT_MANUAL_MARK_MAX_DAYS} calendar days`
      : status === 'LIQUIDATED' ? 'All positions closed' : COVERAGE_LABELS[status],
    totalCurrentValue: current ? ledger.totalCurrentValue : null,
    totalUnrealizedPnL: current ? ledger.totalUnrealizedPnL : null,
    totalUnrealizedPnLPercent: current ? ledger.totalUnrealizedPnLPercent : null,
    historicalValue: status === 'HISTORICAL' ? ledger.totalCurrentValue : null,
  };
}

/**
 * A read-only close-of-day replay of the saved ledger. There is no quote
 * history here: a holding gets a value only from an exact-date manual mark.
 */
export function replayPortfolioAsOf(transactions = [], marks = {}, day, today = portfolioMarketDay()) {
  if (!isSourceClock(day, 'day') || !isSourceClock(today, 'day') || day > today) return null;
  if (transactions.some(tx => !isSourceClock(tx?.date, 'day'))) {
    return { status: 'INVALID_LEDGER', positions: [], totalCurrentValue: null, note: COVERAGE_LABELS.INVALID_LEDGER };
  }
  const datedTransactions = transactions.filter(tx => tx.date <= day);
  const datedMarks = Object.fromEntries(Object.entries(marks).filter(([, mark]) => mark?.asOfDate === day));
  return describePortfolioValuation(datedTransactions, datedMarks, day);
}
