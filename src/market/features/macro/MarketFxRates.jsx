import React from 'react';
import { formatMarketTimestamp } from '../../../utils/marketSession.js';
import { selectFxReferences } from './selectFxReference.js';
import { AUTOMATIC_FX_REFERENCE_PAIRS, SUPPORTED_CURRENCY_PAIRS, formatRateBenchmark } from './fxMath.js';
import { useMacroStore } from './macroStore.js';
import { FxReferenceCredit } from './FxReferenceCredit.jsx';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import '../../components/marketBento.css';

const CBO_URL = 'https://cbo.gov.om/Pages/DFESearch.aspx';
const ECB_URL = 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html';
const DAILY_REFERENCE_PAIRS = [
  ...SUPPORTED_CURRENCY_PAIRS,
  ...AUTOMATIC_FX_REFERENCE_PAIRS.filter(([base]) => base !== 'USD').map(([base, quote]) => (
    { id: base + '/' + quote, base, quote, label: base + ' / ' + quote }
  ))
];

/** Displays each provider reference date and the separate last successful check in IST. */
export function MarketFxRates({ showHistoryLink = false, usdHistoryHref = '#/market-classic?view=currency-macro&pair=USD%2FINR' }) {
  const { state, actions } = useMacroStore();
  const observations = selectFxReferences(state.ratesByPair, DAILY_REFERENCE_PAIRS.map(({ base }) => base));
  return (
    <ul className="md3-source-list md3-fx-rates" aria-label="Dated currency references">
      {DAILY_REFERENCE_PAIRS.map(({ id, base, quote, label }, index) => {
        const observation = observations[index];
        const { observed: rate, historical: expired, checking: isChecking, usePeg, error } = observation;
        const checkedAt = formatMarketTimestamp(rate?.receipt?.checkedAt ?? rate?.checkedAt);
        const source = base === 'OMR' ? CBO_URL : ECB_URL;
        const cadence = !rate || expired
          ? CADENCE_TYPES.UNAVAILABLE
          : (rate.pegDerived || observation.retained || rate.deliveryTier > 1)
            ? CADENCE_TYPES.LAST_TRADED
            : CADENCE_TYPES.EOD;
        const totalTiers = base === 'OMR' ? 4 : 3;
        const tierNum = rate?.deliveryTier || (rate?.pegDerived ? 4 : observation.retained ? 3 : 1);
        return (
          <li key={id} className="md3-source-observation">
            <div className="nw-metal-card__top">
              <strong>{label}</strong>
              <ObservationCadenceBadge
                cadence={cadence}
                tier={rate ? Math.min(tierNum, totalTiers) : undefined}
                totalTiers={rate ? totalTiers : undefined}
                compact
              />
            </div>
            {rate && (
              <>
                {!expired && <span className="md3-fx-value">{formatRateBenchmark(rate.rate, base, quote)}</span>}
                <small className="md3-fx-meta">
                  <span>Reference date <time dateTime={rate.date}>{rate.date}</time></span>
                  {checkedAt && <span>Last checked {checkedAt}</span>}
                  {expired && <span>Historical only</span>}
                  {rate.pegDerived && <span>Peg-derived daily estimate</span>}
                  {observation.retained && (
                    <span>{rate.referenceProvider === 'ecb' ? 'Last verified' : 'Dated reference'}</span>
                  )}
                  <span><FxReferenceCredit rate={rate} /></span>
                </small>
              </>
            )}
            {expired && !error && <span role="status">Rate unavailable.</span>}
            {error && <span role="status">{usePeg ? 'Direct reference unavailable. Showing the peg-derived estimate.' :
              rate && !expired ? 'Refresh failed. Showing the retained rate.' : 'Rate unavailable.'}</span>}
            <div className="md3-source-actions">
              <button type="button" className="portfolio-btn portfolio-btn-secondary btn-xs" disabled={isChecking}
                onClick={() => actions.fetchRate(base, quote, { force: true }).catch(() => {})}>
                {isChecking ? 'Checking ' + label + '…' : (error ? 'Retry ' : observation.hasDirect ? 'Refresh ' : 'Check ') + label}
              </button>
              <a href={source} target="_blank" rel="noopener noreferrer">
                {base === 'OMR' ? 'Official CBO rates' : 'Official ECB references'}
              </a>
              {showHistoryLink && base === 'USD' && (
                <a href={usdHistoryHref}>USD/INR history</a>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
