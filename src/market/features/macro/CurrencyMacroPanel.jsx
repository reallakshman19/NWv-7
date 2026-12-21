/**
 * NewsnWeather Market Desk R2.1 - WP-06 Currency Benchmark Desk Workspace
 * Central-bank benchmark exchange rates, reversible converter, and historical rate trajectories.
 *
 * Conforms to:
 * - Frankfurter benchmark rates and the matching ECB fallback and history for USD/INR
 * - Single-rate reversible swap with zero duplicate network calls (MKT-021)
 * - Reference freshness based on ECB publication days or the legacy elapsed-time limits
 * - Flat array historical rate series with weekend gaps preserved
 * - Component-level error isolation (MKT-032)
 */

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {useHealthScope} from '../../../components/observability/useHealthScope.js';
import {fxScope} from '../health/fxObservability.js';
import { macroStore, useMacroStore } from './macroStore.js';
import { FxReferenceCredit } from './FxReferenceCredit.jsx';
import { evaluateFxRateObservation, canConvertFxRate } from './fxFreshness.js';
import { MarketFxRates } from './MarketFxRates.jsx';
import { SpotMetalsPanel } from './SpotMetalsPanel.jsx';
import { useCommoditiesStore } from './commoditiesClient.js';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import '../../components/marketBento.css';
import {
  SUPPORTED_CURRENCY_PAIRS,
  sanitizeCurrencyAmount,
  calculateConversion,
  formatCurrencyDisplay,
  formatRateBenchmark
} from './fxMath.js';
import { FxLineChart } from './FxLineChart.jsx';
import './macro.css';

export function CurrencyMacroPanel({ onNavigateWorkspace = null, initialPair = 'OMR/INR', providerQuotes = null, usdHistoryHref }) {
  const { state, actions } = useMacroStore();
  const { state: metalsState } = useCommoditiesStore();
  const metalsBadgeCadence =
    metalsState.quotes?.XAU?.cadence === CADENCE_TYPES.LIVE || metalsState.quotes?.XAG?.cadence === CADENCE_TYPES.LIVE
      ? CADENCE_TYPES.LIVE
      : metalsState.quotes?.XAU?.value || metalsState.quotes?.XAG?.value
        ? CADENCE_TYPES.LAST_TRADED
        : CADENCE_TYPES.UNAVAILABLE;

  // FX Currency State
  const [selectedPairId, setSelectedPairId] = useState(initialPair);
  const diagnosticPair=typeof selectedPairId==='string'?fxScope(...selectedPairId.split('/')):null;
  useHealthScope('markets',{filters:{market:diagnosticPair?[diagnosticPair]:[]}});
  const [fromCurrency, setFromCurrency] = useState(initialPair === 'USD/INR' ? 'USD' : 'OMR');
  const [inputAmount, setInputAmount] = useState('100');
  const [historyHorizonDays, setHistoryHorizonDays] = useState(30);

  useEffect(() => {
    if (initialPair === 'USD/INR') void macroStore.fetchRateHistory('USD', 'INR', 30).catch(() => {});
  }, [initialPair]);

  const pairConfig = useMemo(() => {
    return SUPPORTED_CURRENCY_PAIRS.find(p => p.id === selectedPairId) || SUPPORTED_CURRENCY_PAIRS[0];
  }, [selectedPairId]);

  const toCurrency = fromCurrency === pairConfig.base ? pairConfig.quote : pairConfig.base;

  const currentRateItem = state.ratesByPair[selectedPairId];
  const rateData = currentRateItem?.value;
  const effectiveFreshness = evaluateFxRateObservation(rateData);
  const conversionAllowed = canConvertFxRate(rateData);
  const isRateLoading = currentRateItem?.status === 'loading';
  const isRateError = currentRateItem?.status === 'error';

  const pairHistory = state.historyByPair[selectedPairId]?.[historyHorizonDays] || null;
  const historySource = state.historySourcesByPair?.[selectedPairId]?.[historyHorizonDays];

  const handlePairChange = (newPairId) => {
    setSelectedPairId(newPairId);
    const cfg = SUPPORTED_CURRENCY_PAIRS.find(p => p.id === newPairId) || SUPPORTED_CURRENCY_PAIRS[0];
    setFromCurrency(cfg.base);
  };

  const handleSwap = () => {
    setFromCurrency(toCurrency);
  };

  const handleFetchRate = useCallback(() => {
    actions.fetchRate(pairConfig.base, pairConfig.quote, { force: true }).catch(() => {
      // The store exposes the source error; do not leak an unhandled rejection.
    });
  }, [actions, pairConfig.base, pairConfig.quote]);

  // Load history when changing horizon or pair
  const handleLoadHistory = useCallback((days) => {
    setHistoryHorizonDays(days);
    actions.fetchRateHistory(pairConfig.base, pairConfig.quote, days).catch(() => {
      // History error is surfaced in the shared store.
    });
  }, [actions, pairConfig.base, pairConfig.quote]);

  // Perform unrounded conversion
  const conversionResult = useMemo(() => {
    if (!conversionAllowed) return null;
    const cleanAmount = sanitizeCurrencyAmount(inputAmount);
    if (cleanAmount === null) return null;

    return calculateConversion(cleanAmount, rateData.rate, fromCurrency, pairConfig.base);
  }, [rateData, conversionAllowed, inputAmount, fromCurrency, pairConfig.base]);

  return (
    <div className="macro-workspace">
      {/* Top Header Bar */}
      <div className="macro-header">
        <div className="macro-title-group">
          <div className="macro-title-row">
            {onNavigateWorkspace && (
              <button
                type="button"
                className="portfolio-btn portfolio-btn-secondary btn-xs"
                onClick={() => onNavigateWorkspace('overview')}
                title="Return to Market Overview"
              >
                ← Overview
              </button>
            )}
            <h2 className="macro-title">Currency &amp; FX Reference Desk</h2>
          </div>
          <span className="macro-subtitle">
            Central-bank benchmark exchange rates, reversible converter, and historical currency trajectories.
          </span>
        </div>
      </div>

      {/* Regulatory / Reference Benchmark Notice */}
      <div className="macro-disclaimer-banner" role="note">
        <strong>Central-Bank Benchmark Reference:</strong> Dated Frankfurter and ECB-based references. Reversible indicative conversion.
      </div>

      {providerQuotes && <div className="macro-section">{providerQuotes}</div>}

      {/* SECTION 1: CURRENCY BENCHMARK DESK */}
      <section className="macro-section" aria-labelledby="multi-currency-heading">
        <div className="nw-deck__title-row" style={{ marginBottom: 10 }}>
          <h3 id="multi-currency-heading" className="macro-section-title">Dated currency references</h3>
          <ObservationCadenceBadge cadence={CADENCE_TYPES.EOD} compact sourceLabel="Frankfurter · ECB · Currency API · CBO Peg" />
        </div>
        <MarketFxRates showHistoryLink={selectedPairId !== 'USD/INR'} usdHistoryHref={usdHistoryHref} />
      </section>

      {/* SECTION 1B: PRECIOUS METALS & COMMODITIES (GOLD API + 3 FALLBACKS) */}
      <section className="macro-section" aria-labelledby="commodities-metals-heading">
        <div className="nw-deck__title-row" style={{ marginBottom: 10 }}>
          <h3 id="commodities-metals-heading" className="macro-section-title">Precious metals &amp; commodities</h3>
          <ObservationCadenceBadge cadence={metalsBadgeCadence} compact sourceLabel="Gold API + 3 Sources" />
        </div>
        <SpotMetalsPanel />
      </section>

      <section className="macro-section" aria-labelledby="currency-desk-heading">
        <div className="macro-section-header">
          <div>
            <h3 id="currency-desk-heading" className="macro-section-title">Currency Reference Desk</h3>
            <span className="macro-section-desc">Indicative central-bank exchange rates and reversible calculator</span>
          </div>
          <div className="macro-pair-pills">
            {SUPPORTED_CURRENCY_PAIRS.map(pair => (
              <button
                key={pair.id}
                type="button"
                className={`portfolio-btn btn-sm ${selectedPairId === pair.id ? 'portfolio-btn-primary' : 'portfolio-btn-secondary'}`}
                onClick={() => handlePairChange(pair.id)}
              >
                {pair.label}
              </button>
            ))}
          </div>
        </div>

        <div className="macro-grid-two-col">
          {/* Left Column: Converter Card */}
          <div className="macro-panel-card">
            <h4 className="card-heading">Currency Calculator</h4>

            <div className="fx-converter-grid">
              <div className="fx-input-group">
                <label htmlFor="fx-panel-input" className="fx-field-label">
                  Amount ({fromCurrency})
                </label>
                <div className="fx-input-wrapper">
                  <span className="fx-currency-addon font-mono">{fromCurrency}</span>
                  <input
                    id="fx-panel-input"
                    type="number"
                    min="0"
                    step="any"
                    className="portfolio-input font-mono fx-number-input"
                    placeholder="100"
                    value={inputAmount}
                    onChange={e => setInputAmount(e.target.value)}
                  />
                </div>
              </div>

              <div className="fx-swap-button-col">
                <button
                  type="button"
                  className="portfolio-btn portfolio-btn-secondary fx-swap-btn"
                  onClick={handleSwap}
                  title="Reverse conversion direction"
                  aria-label="Swap currencies"
                >
                  ⇄
                </button>
              </div>

              <div className="fx-result-group">
                <span className="fx-field-label">Converted ({toCurrency})</span>
                <div className="fx-result-box font-mono" role="status" aria-live="polite">
                  {conversionResult !== null
                    ? formatCurrencyDisplay(conversionResult, toCurrency)
                    : '—'}
                </div>
              </div>
            </div>

            {/* Rate Status Info */}
            <div className="fx-rate-status-bar">
              {rateData ? (
                <div className="fx-rate-info">
                  <span className="fx-benchmark-text font-mono">
                    {formatRateBenchmark(rateData.rate, pairConfig.base, pairConfig.quote)}
                  </span>
                  <span className="fx-date-badge text-muted">
                    (As of {rateData.date}) · <FxReferenceCredit rate={rateData} />
                  </span>
                  {effectiveFreshness?.freshness !== 'EXPIRED' &&
                    (effectiveFreshness?.freshness === 'DATED_WARNING' || rateData.recovered) && (
                    <span className="portfolio-badge badge-warning" title={effectiveFreshness?.warning}>
                      {rateData.referenceProvider === 'ecb' ? 'Last verified' : 'Dated Warning (36h+)'}
                    </span>
                  )}
                  {effectiveFreshness?.freshness === 'EXPIRED' && (
                    <span className="portfolio-badge badge-error" title={effectiveFreshness?.warning}>
                      {rateData.referenceProvider === 'ecb' ? 'Historical only' : 'Expired Rate (72h+)'}
                    </span>
                  )}
                </div>
              ) : isRateError ? (
                <div className="fx-rate-info">
                  <span className="text-danger font-mono">{currentRateItem.error}</span>
                </div>
              ) : (
                <div className="fx-rate-info">
                  <span className="text-muted">Select a pair to check its reference rate.</span>
                </div>
              )}

              <button
                type="button"
                className="portfolio-btn portfolio-btn-secondary btn-xs"
                onClick={handleFetchRate}
                disabled={isRateLoading}
              >
                {isRateLoading ? 'Checking…' : rateData ? 'Refresh Rate' : 'Check Reference Rate'}
              </button>
            </div>

            <div className="fx-policy-note">
              <strong>Reference rates:</strong> Providers set their own retail and remittance rates.
            </div>
          </div>

          {/* Right Column: Historical FX Trajectory */}
          <div className="macro-panel-card">
            <div className="card-header-with-actions">
              <h4 className="card-heading">{pairConfig.label} Rate Trajectory</h4>
              <div className="macro-horizon-bar" role="group" aria-label="Select historical horizon">
                {[7, 30, 90].map(days => (
                  <button
                    key={days}
                    type="button"
                    className={`portfolio-btn btn-xs ${historyHorizonDays === days ? 'portfolio-btn-primary' : 'portfolio-btn-outline'}`}
                    onClick={() => handleLoadHistory(days)}
                  >
                    {days}D
                  </button>
                ))}
              </div>
            </div>

            {state.historyLoading ? (
              <div className="macro-loading-status" role="status">
                Loading authentic daily rate series…
              </div>
            ) : state.historyError ? (
              <div className="portfolio-alert portfolio-alert-warning" role="alert">
                {state.historyError}
              </div>
            ) : pairHistory ? (
              <>
                <FxLineChart
                  data={pairHistory}
                  unit="₹"
                  title={`${pairConfig.label} Daily Benchmark`}
                />
                <small>
                  {selectedPairId === 'USD/INR'
                    ? <FxReferenceCredit rate={{ deliverySource: historySource }} history />
                    : 'Frankfurter daily blended references'}
                </small>
              </>
            ) : (
              <div className="macro-chart-prompt">
                <p>Click 7D, 30D, or 90D to load historical daily rates.</p>
                <button
                  type="button"
                  className="portfolio-btn portfolio-btn-secondary btn-sm"
                  onClick={() => handleLoadHistory(historyHorizonDays)}
                >
                  Load {historyHorizonDays}-Day Trend
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 3: OFFICIAL REFERENCE LINKS & POLICY GUIDANCE */}
      <section className="macro-section macro-footer-section">
        <h4 className="footer-section-title">Official Verification &amp; Reference Sources</h4>
        <div className="macro-links-grid">
          <a
            href="https://cbo.gov.om/Pages/DFESearch.aspx"
            target="_blank"
            rel="noopener noreferrer"
            className="macro-ext-link"
          >
            Central Bank of Oman (CBO) ↗
          </a>
          <a
            href="https://www.rbi.org.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="macro-ext-link"
          >
            Reserve Bank of India (RBI) ↗
          </a>
          <a
            href="https://frankfurter.dev/"
            target="_blank"
            rel="noopener noreferrer"
            className="macro-ext-link"
          >
            Frankfurter API Documentation ↗
          </a>
        </div>
      </section>
    </div>
  );
}
