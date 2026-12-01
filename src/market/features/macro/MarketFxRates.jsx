import React from 'react';
import { formatMarketTimestamp } from '../../../utils/marketSession.js';
import { evaluateFxRateObservation } from './fxFreshness.js';
import { AUTOMATIC_FX_REFERENCE_PAIRS, SUPPORTED_CURRENCY_PAIRS, formatRateBenchmark } from './fxMath.js';
import { useMacroStore } from './macroStore.js';
import { FxReferenceCredit } from './FxReferenceCredit.jsx';

const CBO_URL = 'https://cbo.gov.om/Pages/DFESearch.aspx';
const ECB_URL = 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html';
// The CBO publishes a fixed parity of 2.6008 USD per OMR.
const USD_PER_OMR_PEG = 2.6008;
const DAILY_REFERENCE_PAIRS = [
  ...SUPPORTED_CURRENCY_PAIRS,
  ...AUTOMATIC_FX_REFERENCE_PAIRS.filter(([base]) => base !== 'USD').map(([base, quote]) => (
    { id: base + '/' + quote, base, quote, label: base + ' / ' + quote }
  ))
];

function estimateOmrInr(usdInr) {
  const freshness = evaluateFxRateObservation(usdInr);
  if (usdInr?.referenceProvider !== 'ecb' || !freshness || freshness.freshness === 'EXPIRED' ||
      !Number.isFinite(usdInr.rate) || usdInr.rate <= 0) return null;
  return { ...usdInr, rate: usdInr.rate * USD_PER_OMR_PEG, pegDerived: true };
}

/** Displays each provider reference date and the separate last successful check in IST. */
export function MarketFxRates({ showHistoryLink = false }) {
  const { state, actions } = useMacroStore();
  const pegEstimate = estimateOmrInr(state.ratesByPair['USD/INR']?.value);
  return (
    <ul className="md3-source-list md3-fx-rates" aria-label="Dated currency references">
      {DAILY_REFERENCE_PAIRS.map(({ id, base, quote, label }) => {
        const item = state.ratesByPair[id];
        const direct = item?.value;
        const directExpired = evaluateFxRateObservation(direct)?.freshness === 'EXPIRED';
        const usePeg = base === 'OMR' && pegEstimate && (!direct || directExpired || direct.date < pegEstimate.date);
        const rate = usePeg ? pegEstimate : direct;
        const isChecking = item?.status === 'loading';
        const freshness = evaluateFxRateObservation(rate);
        const checkedAt = formatMarketTimestamp(rate?.receipt?.checkedAt ?? rate?.checkedAt);
        const source = base === 'OMR' ? CBO_URL : ECB_URL;
        const expired = freshness?.freshness === 'EXPIRED';
        return (
          <li key={id} className="md3-source-observation">
            <strong>{label}</strong>
            {rate && (
              <>
                {!expired && <span className="md3-fx-value">{formatRateBenchmark(rate.rate, base, quote)}</span>}
                <small className="md3-fx-meta">
                  <span>Reference date <time dateTime={rate.date}>{rate.date}</time></span>
                  {checkedAt && <span>Last checked {checkedAt}</span>}
                  {expired && <span>Historical only</span>}
                  {rate.pegDerived && <span>Peg-derived daily estimate</span>}
                  {!expired && (freshness?.freshness === 'DATED_WARNING' || rate.recovered) && (
                    <span>{rate.referenceProvider === 'ecb' ? 'Last verified' : 'Dated reference'}</span>
                  )}
                  <span><FxReferenceCredit rate={rate} /></span>
                </small>
              </>
            )}
            {expired && !item?.error && <span role="status">Rate unavailable.</span>}
            {item?.error && <span role="status">{usePeg ? 'Direct reference unavailable. Showing the peg-derived estimate.' :
              rate && !expired ? 'Refresh failed. Showing the retained rate.' : 'Rate unavailable.'}</span>}
            <div className="md3-source-actions">
              <button type="button" className="portfolio-btn portfolio-btn-secondary btn-xs" disabled={isChecking}
                onClick={() => actions.fetchRate(base, quote, { force: true }).catch(() => {})}>
                {isChecking ? 'Checking ' + label + '…' : (item?.error ? 'Retry ' : direct ? 'Refresh ' : 'Check ') + label}
              </button>
              <a href={source} target="_blank" rel="noopener noreferrer">
                {base === 'OMR' ? 'Official CBO rates' : 'Official ECB references'}
              </a>
              {showHistoryLink && base === 'USD' && (
                <a href="#/markets?view=currency-macro&pair=USD%2FINR">USD/INR history</a>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
