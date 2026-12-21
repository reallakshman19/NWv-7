/**
 * Synthetic demo sample portfolio spanning NSE/BSE equities and AMFI mutual funds
 * (with fractional SIP units, partial sells, realized P&L, and dated manual marks).
 * All prices/NAVs in this sample are explicit local user-demo marks, never live quotes.
 */

import { portfolioMarketDay } from './portfolioValuation.js';

export const DEMO_PORTFOLIO_ID = 'demo-stocks-mf';
export const DEMO_PORTFOLIO_NAME = 'Demo Sample (Stocks & MF)';

export function isDemoSamplePortfolio(portfolio) {
  return Boolean(portfolio &&
    /^demo-stocks-mf(?:-\d+)?$/.test(portfolio.id) &&
    (portfolio.purpose === 'demo-stocks-mf' || (
      portfolio.transactions?.some(tx => tx.id === 'demo_tx_reliance_buy1') &&
      portfolio.transactions?.some(tx => tx.id === 'demo_tx_ppfcf_sip1'))));
}

export const DEMO_INSTRUMENT_LABELS = Object.freeze({
  'NSE:RELIANCE': 'Reliance Industries Ltd',
  'NSE:TCS': 'Tata Consultancy Services',
  'BSE:HDFCBANK': 'HDFC Bank Ltd (BSE)',
  'NSE:INFY': 'Infosys Ltd',
  'FUND:122639': 'Parag Parikh Flexi Cap Direct (AMFI)',
  'FUND:125497': 'SBI Small Cap Fund - Direct Plan - Growth (AMFI)',
});

function shiftIsoDays(baseIsoDay, deltaDays) {
  const [y, m, d] = baseIsoDay.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Builds a deterministic JSON-importable demo portfolio payload covering
 * multi-lot equities (active + closed) and fractional mutual fund units.
 *
 * @param {string} [asOfDay] YYYY-MM-DD valuation mark date (defaults to IST market day)
 * @returns {object}
 */
export function buildDemoSamplePortfolioPayload(asOfDay = portfolioMarketDay()) {
  const recordedAt = new Date().toISOString();
  const transactions = [
    {
      id: 'demo_tx_reliance_buy1',
      type: 'BUY',
      instrumentKey: 'NSE:RELIANCE',
      date: shiftIsoDays(asOfDay, -320),
      sequenceIndex: 0,
      quantity: 10,
      price: 1240,
      fee: 25,
      notes: 'Core equity lot 1 (NSE)',
    },
    {
      id: 'demo_tx_reliance_buy2',
      type: 'BUY',
      instrumentKey: 'NSE:RELIANCE',
      date: shiftIsoDays(asOfDay, -210),
      sequenceIndex: 0,
      quantity: 10,
      price: 1320,
      fee: 25,
      notes: 'Core equity lot 2 accumulation',
    },
    {
      id: 'demo_tx_reliance_sell1',
      type: 'SELL',
      instrumentKey: 'NSE:RELIANCE',
      date: shiftIsoDays(asOfDay, -105),
      sequenceIndex: 0,
      quantity: 5,
      price: 1420,
      fee: 20,
      notes: 'Partial profit booking (5 shares)',
    },
    {
      id: 'demo_tx_tcs_buy1',
      type: 'BUY',
      instrumentKey: 'NSE:TCS',
      date: shiftIsoDays(asOfDay, -260),
      sequenceIndex: 0,
      quantity: 6,
      price: 3650,
      fee: 30,
      notes: 'IT services anchor holding',
    },
    {
      id: 'demo_tx_hdfcbank_buy1',
      type: 'BUY',
      instrumentKey: 'BSE:HDFCBANK',
      date: shiftIsoDays(asOfDay, -180),
      sequenceIndex: 0,
      quantity: 15,
      price: 1610,
      fee: 20,
      notes: 'Private bank holding (BSE listing)',
    },
    {
      id: 'demo_tx_infy_buy1',
      type: 'BUY',
      instrumentKey: 'NSE:INFY',
      date: shiftIsoDays(asOfDay, -290),
      sequenceIndex: 0,
      quantity: 10,
      price: 1520,
      fee: 20,
      notes: 'Swing position entry',
    },
    {
      id: 'demo_tx_infy_sell1',
      type: 'SELL',
      instrumentKey: 'NSE:INFY',
      date: shiftIsoDays(asOfDay, -140),
      sequenceIndex: 0,
      quantity: 10,
      price: 1680,
      fee: 25,
      notes: 'Full exit for realized gain check',
    },
    {
      id: 'demo_tx_ppfcf_sip1',
      type: 'BUY',
      instrumentKey: 'FUND:122639',
      date: shiftIsoDays(asOfDay, -280),
      sequenceIndex: 0,
      quantity: 145.672,
      price: 78.4,
      fee: 0,
      notes: 'Parag Parikh Flexi Cap SIP #1 (fractional units)',
    },
    {
      id: 'demo_tx_ppfcf_sip2',
      type: 'BUY',
      instrumentKey: 'FUND:122639',
      date: shiftIsoDays(asOfDay, -150),
      sequenceIndex: 0,
      quantity: 120.25,
      price: 82.1,
      fee: 0,
      notes: 'Parag Parikh Flexi Cap SIP #2',
    },
    {
      id: 'demo_tx_ppfcf_redeem1',
      type: 'SELL',
      instrumentKey: 'FUND:122639',
      date: shiftIsoDays(asOfDay, -45),
      sequenceIndex: 0,
      quantity: 40.922,
      price: 86.5,
      fee: 0,
      notes: 'Partial MF redemption (fractional)',
    },
    {
      id: 'demo_tx_sbisml_buy1',
      type: 'BUY',
      instrumentKey: 'FUND:125497',
      date: shiftIsoDays(asOfDay, -195),
      sequenceIndex: 0,
      quantity: 82.455,
      price: 178.5,
      fee: 0,
      notes: 'SBI Small Cap Fund lump-sum',
    },
  ];

  const manualPriceMarks = {
    'NSE:RELIANCE': { price: 1385, asOfDate: asOfDay, recordedAt },
    'NSE:TCS': { price: 3920, asOfDate: asOfDay, recordedAt },
    'BSE:HDFCBANK': { price: 1745, asOfDate: asOfDay, recordedAt },
    'FUND:122639': { price: 85.42, asOfDate: asOfDay, recordedAt },
    'FUND:125497': { price: 192.1, asOfDate: asOfDay, recordedAt },
  };

  return {
    version: 1,
    portfolio: {
      id: DEMO_PORTFOLIO_ID,
      name: DEMO_PORTFOLIO_NAME,
      purpose: DEMO_PORTFOLIO_ID,
      transactions,
      manualPriceMarks,
    },
  };
}

/**
 * Computes asset-class totals (Equities vs Mutual Funds) from replayed positions.
 * @param {Array<object>} positions
 * @returns {{ stocks: object, funds: object }}
 */
export function summarizePortfolioByAssetClass(positions = []) {
  const initBucket = () => ({
    activeCount: 0,
    closedCount: 0,
    costBasis: 0,
    currentValue: 0,
    hasCompleteMarks: true,
    hasUnknownFees:false,
    unrealizedPnL: 0,
    realizedPnL: 0,
  });

  const stocks = initBucket();
  const funds = initBucket();

  for (const pos of positions) {
    const bucket = pos.assetType === 'FUND' || pos.exchange === 'FUND' ? funds : stocks;
    bucket.hasUnknownFees ||= !!pos.unknownFees;
    bucket.realizedPnL += Number(pos.realizedPnL || 0);
    if (pos.currentQty > 0) {
      bucket.activeCount += 1;
      bucket.costBasis += Number(pos.remainingCostBasis || 0);
      if (pos.hasValuation && Number.isFinite(pos.currentValue)) {
        bucket.currentValue += pos.currentValue;
        bucket.unrealizedPnL += Number(pos.unrealizedPnL || 0);
      } else {
        bucket.hasCompleteMarks = false;
      }
    } else {
      bucket.closedCount += 1;
    }
  }

  for (const b of [stocks, funds]) {
    b.costBasis = b.hasUnknownFees?null:Math.round(b.costBasis * 100) / 100;
    b.currentValue = b.activeCount === 0 ? 0 : b.hasCompleteMarks ? Math.round(b.currentValue * 100) / 100 : null;
    b.unrealizedPnL = b.hasUnknownFees?null:b.activeCount === 0 ? 0 : b.hasCompleteMarks ? Math.round(b.unrealizedPnL * 100) / 100 : null;
    b.realizedPnL = b.hasUnknownFees?null:Math.round(b.realizedPnL * 100) / 100;
  }

  return { stocks, funds };
}
