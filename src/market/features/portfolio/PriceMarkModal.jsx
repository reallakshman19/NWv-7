import {hasVerifiedLocalSourceMark,lookupLocalSourceMark} from './localSourceMark.js';
import { finishMarketWrite } from '../../contracts/localRecordReconciliation.js';
/**
 * NewsnWeather Market Desk R2.1 - WP-04 Price Mark Modal
 * Shows the NSE quote link when available and saves a user-entered price and date for the holding.
 */

import React, { useState } from 'react';
import {usePortfolioDialogFocus} from './usePortfolioDialogFocus.js';
import { portfolioMarketDay } from './portfolioValuation.js';
import { parsePortfolioPositionKey,positionKeyLabel } from './listingIdentity.js';
import { MFAPI_HISTORY_LOCAL } from '../nav/mfapiHistoryFile.js';
import { equityQuoteUrl } from '../../../services/indiaMarketTools.js';
import { MultiTierDeck } from '../../components/MultiTierDeck.jsx';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import { getPlenitudeWidgetUrl } from '../indices/headlineIndexResolution.js';
import { useFundStore } from '../funds/fundStore.js';
import '../../components/marketBento.css';

function PriceMarkDialog({
  onClose,
  onSave,
  onDelete,
  instrumentKey,
  currentMark = null, currentMarkVerified=false, legacyMark=null, transactions=[]
}) {
  const [price, setPrice] = useState(() => (currentMark && typeof currentMark.price === 'number') ? String(currentMark.price) : '');
  const [asOfDate, setAsOfDate] = useState(() => currentMark?.asOfDate || portfolioMarketDay());
  const [error, setError] = useState(null);
  const [localSource,setLocalSource]=useState(currentMark?.localSource??null);
  const sourceVerified=localSource===currentMark?.localSource?currentMarkVerified:hasVerifiedLocalSourceMark(localSource);
  const [legacyReviewed,setLegacyReviewed]=useState(false);
  const { actions: fundActions } = useFundStore();
  const [lookupBusy, setLookupBusy] = useState(false);
  const [sourcesExpanded, setSourcesExpanded] = useState(false);
  const dialogRef=usePortfolioDialogFocus(true,onClose);
  const target=parsePortfolioPositionKey(instrumentKey);
  const instrument=target?.parsed;
  const quoteUrl = instrument?.exchange === 'NSE' ? equityQuoteUrl(instrument.symbol) : null;
  const isFundHolding = instrument?.type === 'FUND' || instrumentKey?.startsWith('FUND:');
  const schemeCode = isFundHolding ? (instrument?.symbol || instrumentKey.split(':').pop()) : null;

  const handleFetchFundNavMark = async () => {
    if (!schemeCode || lookupBusy || target?.identity) return;
    setLookupBusy(true);
    setError(null);
    try {
      const obs = await fundActions.fetchSchemeNav(schemeCode, { force: true });
      if (obs?.nav) {
        setLocalSource(null);
        setPrice(String(obs.nav));
        if (obs.date && /^\d{4}-\d{2}-\d{2}$/.test(obs.date)) {
          setAsOfDate(obs.date);
        }
      }
    } catch (err) {
      setError(err?.message || 'Unable to fetch scheme NAV right now');
    } finally {
      setLookupBusy(false);
    }
  };

  async function loadLocalMark(kind){
    if(lookupBusy)return;
    setLookupBusy(true);setError(null);
    try{const source=await lookupLocalSourceMark(transactions,instrumentKey,asOfDate,kind);setPrice(String(source.price));setLocalSource(source);}
    catch(error){setError(error.message);}finally{setLookupBusy(false);}
  }
  const handleSubmit = (e) => {
    e.preventDefault();
    if(lookupBusy)return;
    setError(null);

    const numPrice = Number(price);
    if (isNaN(numPrice) || numPrice <= 0) {
      setError('Price mark must be a positive number greater than 0');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
      setError('Date must be in YYYY-MM-DD format');
      return;
    }

    // Unchanged existing receipt is not a new manual mark or a false re-verification.
    if(currentMark&&numPrice===currentMark.price&&asOfDate===currentMark.asOfDate&&
      (localSource===currentMark.localSource||(!localSource&&!currentMark.localSource))){onClose();return;}
    finishMarketWrite(onSave(instrumentKey,numPrice,asOfDate,localSource),res=>{if(res&&!res.ok)setError(res.error||'Failed to record price mark');else onClose();});
  };

  const handleDelete = () => {
    if (onDelete) {
      finishMarketWrite(onDelete(instrumentKey),res=>{if(res&&!res.ok)setError(res.error||'Failed to remove mark');else onClose();});
    }
  };

  return (
    <div className="portfolio-modal-overlay" role="presentation">
      <div
        className="portfolio-modal" ref={dialogRef} tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mark-modal-title"
      >
        <div className="portfolio-modal-header">
          <div className="nw-deck__title-row">
            <h3 id="mark-modal-title">Manual Price Mark: {positionKeyLabel(instrumentKey)}</h3>
            <ObservationCadenceBadge
              cadence={isFundHolding ? CADENCE_TYPES.EOD : CADENCE_TYPES.LAST_TRADED}
              compact
              sourceLabel={isFundHolding ? 'AMFI EOD / Manual' : 'User Mark'}
            />
          </div>
          <button
            type="button"
            className="portfolio-btn-close"
            onClick={onClose}
            aria-label="Close dialog"
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="portfolio-modal-form">
          <div className="portfolio-disclaimer-box">
            <strong>Price source</strong>
            <p>
              Enter the price per unit for this listing and the date shown by the exchange or your broker.
              Your saved mark is used for current value, unrealized P&amp;L, and XIRR.
            </p>
            <p><button type="button" className="portfolio-btn portfolio-btn-secondary" disabled={lookupBusy} onClick={()=>loadLocalMark()}>Use exact local report for selected date</button></p>
            {isFundHolding&&<p><button type="button" className="portfolio-btn portfolio-btn-secondary" disabled={lookupBusy} onClick={()=>loadLocalMark(MFAPI_HISTORY_LOCAL)}>Use exact local MFapi history for selected date</button></p>}
            {localSource&&<p role="status">{sourceVerified?'Verified local receipt':'Saved receipt unverified'} · {localSource.kind} · {localSource.fileName} · record {localSource.sourceRow} · {localSource.date} · <span title={localSource.reportDigest}>SHA-256 {localSource.reportDigest.slice(0,16)}</span></p>}
            {quoteUrl && (
              <p>
                <a href={quoteUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>
                  View {instrument.symbol} on NSE ↗
                </a>
              </p>
            )}
            {isFundHolding && schemeCode && !target?.identity && (
              <p style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="nw-btn nw-btn--primary"
                  disabled={lookupBusy}
                  onClick={handleFetchFundNavMark}
                >
                  {lookupBusy ? 'Checking AMFI NAV…' : `Auto-fill Latest EOD NAV (${schemeCode})`}
                </button>
              </p>
            )}
          </div>

          {legacyMark&&<div className="portfolio-disclaimer-box" aria-label="Legacy code-only mark review">
            <strong>Retained code-only mark — not applied</strong>
            <p>{legacyMark.base} · ₹{legacyMark.price} · {legacyMark.date} · {legacyMark.priorSource}. It may belong to a different listing.</p>
            <button type="button" className="portfolio-btn portfolio-btn-secondary" disabled={lookupBusy} onClick={()=>{setAsOfDate(legacyMark.date);setPrice('');setLocalSource(null);setLegacyReviewed(false);}}>Use date to check exact source</button>
            <button type="button" className="portfolio-btn portfolio-btn-secondary" disabled={lookupBusy} onClick={()=>{setAsOfDate(legacyMark.date);setPrice(String(legacyMark.price));setLocalSource(null);setLegacyReviewed(true);}}>Review as manual mark</button>
            {legacyReviewed&&<p role="status">Confirm the price belongs to this exact listing before Save Mark. No source verification is copied. The original code-only mark remains unchanged.</p>}
          </div>}
          {currentMark?.localSource&&!localSource&&<p role="status">Manual entry will replace the current source receipt if saved. To keep source provenance, use the exact local report for the selected date.</p>}
          <details
            style={{ marginBottom: 12 }}
            open={sourcesExpanded}
            onToggle={(e) => setSourcesExpanded(e.currentTarget.open)}
          >
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Open price reference sources</summary>
            <div style={{ marginTop: 8 }}>
              {sourcesExpanded && (
                <MultiTierDeck
                  title={`${instrument?.symbol || instrumentKey} Mark Reference`}
                compact
                tiers={[
                  ...(isFundHolding && schemeCode && !target?.identity
                    ? [
                        {
                          id: `mark-mfapi-${schemeCode}`,
                          label: 'MFapi AMFI EOD NAV',
                          shortLabel: 'MFapi EOD',
                          publisher: 'MFapi',
                          kind: 'custom',
                          cadence: CADENCE_TYPES.EOD,
                          render: () => (
                            <button type="button" className="nw-btn nw-btn--secondary" onClick={handleFetchFundNavMark} disabled={lookupBusy}>
                              {lookupBusy ? 'Loading…' : `Pull MFapi NAV (${schemeCode})`}
                            </button>
                          ),
                        },
                      ]
                    : []),
                  ...(isFundHolding && schemeCode
                    ? [
                        {
                          id: `mark-plenitude-${instrumentKey}`,
                          sourceId: 'plenitude-nse-indices',
                          label: 'Plenitude Fund View',
                          shortLabel: 'Plenitude Live',
                          publisher: 'Plenitude Connect',
                          kind: 'plenitude',
                          cadence: CADENCE_TYPES.LIVE,
                          exchangeSessionSensitive: true,
                          frameHeight: 300,
                          instrument: {
                            type: 'FUND',
                            instrumentId: `FUND:${schemeCode}`,
                            currency: 'INR',
                            displayName: schemeCode,
                          },
                          buildUrl: (look) =>
                            getPlenitudeWidgetUrl('fund', { code: schemeCode }, look, {
                              type: 'FUND',
                              instrumentId: `FUND:${schemeCode}`,
                              currency: 'INR',
                              displayName: schemeCode,
                            }),
                        },
                      ]
                    : instrument?.exchange === 'BSE' && instrument?.symbol
                      ? [
                          {
                            id: `mark-tv-bse-${instrumentKey}`,
                            sourceId: 'tradingview-bse',
                            label: `BSE:${instrument.symbol} on TradingView`,
                            shortLabel: 'BSE EOD (TV)',
                            publisher: 'TradingView BSE',
                            kind: 'tradingview',
                            cadence: CADENCE_TYPES.EOD,
                            frameHeight: 220,
                            instrument: {
                              type: 'EQUITY',
                              instrumentId: `EQUITY:BSE:${instrument.symbol}`,
                              currency: 'INR',
                              displayName: instrument.symbol,
                            },
                            scriptUrl: 'https://s3.tradingview.com/external-embedding/embed-widget-symbol-info.js',
                            config: {
                              symbol: `BSE:${instrument.symbol}`,
                              width: '100%',
                              locale: 'en',
                            },
                          },
                        ]
                      : instrument?.exchange === 'NSE' && instrument?.symbol
                        ? [
                            {
                              id: `mark-plenitude-${instrumentKey}`,
                              sourceId: 'plenitude-nse-indices',
                              label: 'Plenitude Live Equity',
                              shortLabel: 'Plenitude Live',
                              publisher: 'Plenitude Connect',
                              kind: 'plenitude',
                              cadence: CADENCE_TYPES.LIVE,
                              exchangeSessionSensitive: true,
                              frameHeight: 300,
                              instrument: {
                                type: 'EQUITY',
                                instrumentId: `EQUITY:NSE:${instrument.symbol}`,
                                currency: 'INR',
                                displayName: instrument.symbol,
                              },
                              buildUrl: (look) =>
                                getPlenitudeWidgetUrl('stock', { symbol: instrument.symbol }, look, {
                                  type: 'EQUITY',
                                  instrumentId: `EQUITY:NSE:${instrument.symbol}`,
                                  currency: 'INR',
                                  displayName: instrument.symbol,
                                }),
                            },
                          ]
                        : []),
                  {
                    id: `mark-official-${instrumentKey}`,
                    label: 'Official Exchange / Broker Mark',
                    shortLabel: 'Official Portal',
                    publisher: isFundHolding ? 'AMFI India' : 'NSE & BSE India',
                    kind: 'links',
                    cadence: CADENCE_TYPES.LAST_TRADED,
                    links: isFundHolding
                      ? [{ label: 'AMFI NAV Portal', href: 'https://www.amfiindia.com/net-asset-value/nav-history' }]
                      : [
                          ...(quoteUrl ? [{ label: `NSE Quote (${instrument.symbol})`, href: quoteUrl }] : []),
                          { label: 'BSE India', href: 'https://www.bseindia.com/' },
                        ],
                  },
                ]}
                />
              )}
            </div>
          </details>

          {error && (
            <div className="portfolio-alert portfolio-alert-error" role="alert">
              {error}
            </div>
          )}

          <div className="portfolio-form-row">
            <div className="portfolio-form-group portfolio-form-group-lg">
              <label htmlFor="mark-price" className="portfolio-form-label">
                Unit Price (₹)
              </label>
              <input
                id="mark-price"
                type="number"
                min="0.0001"
                step="0.0001"
                className="portfolio-input"
                placeholder="e.g. 1540.25"
                value={price}
                disabled={lookupBusy}
                onChange={(e) => {setPrice(e.target.value);setLocalSource(null);}}
                required
              />
            </div>

            <div className="portfolio-form-group portfolio-form-group-lg">
              <label htmlFor="mark-date" className="portfolio-form-label">
                As of Date
              </label>
              <input
                id="mark-date"
                type="date"
                className="portfolio-input"
                value={asOfDate}
                disabled={lookupBusy}
                onChange={(e) => {setAsOfDate(e.target.value);setLocalSource(null);}}
                required
              />
            </div>
          </div>

          {currentMark && currentMark.recordedAt && (
            <div className="portfolio-mark-meta">
              Last updated: {new Date(currentMark.recordedAt).toLocaleString()}
            </div>
          )}

          <div className="portfolio-modal-actions space-between">
            {currentMark ? (
              <button
                type="button"
                className="portfolio-btn portfolio-btn-danger"
                onClick={handleDelete}
              >
                Clear Mark
              </button>
            ) : <span />}

            <div className="portfolio-action-group">
              <button
                type="button"
                className="portfolio-btn portfolio-btn-secondary"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="portfolio-btn portfolio-btn-primary"
                disabled={lookupBusy}
              >
                Save Mark
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function PriceMarkModal(props) {
  if (!props.isOpen || !props.instrumentKey) return null;
  return <PriceMarkDialog {...props} key={props.instrumentKey} />;
}
