import {usePortfolioMarketDay} from '../portfolio/usePortfolioMarketDay.js';
import { useInstrumentMaster } from '../catalog/catalogStore.js';
import { finishMarketWrite } from '../../contracts/localRecordReconciliation.js';
/**
 * NewsnWeather Market Desk R2.1 - WP-05 Mutual Funds Panel Workspace
 * Comprehensive Mutual Funds Research, NAV Acquisition, Risk Analytics & Comparison.
 *
 * Conforms to:
 * - Strict scheme identity (meta.scheme_code verification)
 * - 7-day lookback window algorithm for trailing returns & 365.25 CAGR
 * - 4,000-point truncation semantics & Available-period CAGR
 * - Multi-scheme common-date comparative analysis
 * - WP-08 calcSip contract delegation
 * - Formula-injection protected JSON/CSV import/export
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { describeFundNav } from '../../contracts/observationDisplay.js';
import { formatMarketTimestamp } from '../../../utils/marketSession.js';
import { OPEN_SOURCE_REFERENCE_LINKS } from '../../../services/marketFreeOpenPolicy.js';
import { useFundStore } from './fundStore.js';
import {fundScope} from '../health/instrumentObservability.js';
import {useHealthScope} from '../../../components/observability/useHealthScope.js';
import { fundClient } from './fundClient.js';
import { searchLocalFundSuggestions } from './fundDirectory.js';
import { recordMarketSourceObservation, recordMarketSourceFailure } from '../health/marketSourceRecorder.js';
import {
  fundNavDateWindow,
  calculateTrailingReturns,
  calculateMaxDrawdown,
  calculateAnnualizedVolatility
} from './fundMath.js';
import { ResearchIndicatorsPanel } from '../history/ResearchIndicatorsPanel.jsx';
import { navSeriesQuality } from '../history/historyQuality.js';
import { FundNavChart } from './FundNavChart.jsx';
import { FundCompareModal } from './FundCompareModal.jsx';
import { FundSipModal } from './FundSipModal.jsx';
import { MultiTierDeck } from '../../components/MultiTierDeck.jsx';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import { getPlenitudeWidgetUrl } from '../indices/headlineIndexResolution.js';
import '../../components/marketBento.css';
import './funds.css';

// Curated identities and NAVs must come from verified on-demand MFapi results.
export const BENCHMARK_FUNDS = Object.freeze([]);

export function FundsPanel({ initialCode = null, onNavigateWorkspace = null }) {
  const { state, actions } = useFundStore();

  const [activeTab, setActiveTab] = useState(() => (initialCode ? 'RESEARCH' : 'SAVED')); // 'SAVED' | 'RESEARCH' | 'SEARCH'
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const immediateSearchRef = useRef(false);

  const [selectedResearchCode, setSelectedResearchCode] = useState(() => initialCode || state.selectedCode || state.savedCodes[0] || null);
  const [historyRange, setHistoryRange] = useState('1Y');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(null);
  const [windowRequest, setWindowRequest] = useState({});
  const windowControllers = useRef(new Map());

  // Modals
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [isSipOpen, setIsSipOpen] = useState(false);

  // Sync initialCode prop change during render
  const [prevInitialCode, setPrevInitialCode] = useState(initialCode);
  if (initialCode && initialCode !== prevInitialCode) {
    setPrevInitialCode(initialCode);
    setSelectedResearchCode(initialCode);
    setActiveTab('RESEARCH');
  }

  useHealthScope('markets',{filters:{market:(activeTab==='RESEARCH'?[fundScope(selectedResearchCode,true)]:activeTab==='SAVED'?state.savedCodes.map(code=>fundScope(code)):[]).filter(Boolean)}});

  // Load history when entering research view or changing selected scheme
  const loadActiveHistory = useCallback(async (code, force = false) => {
    if (!code) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      await actions.fetchSchemeHistory(code, { force });
    } catch (err) {
      setHistoryError(err.message || 'Failed to load historical observations');
    } finally {
      setHistoryLoading(false);
    }
  }, [actions]);

  const loadWindowHistory = useCallback(async (code) => {
    if (!code || windowControllers.current.has(code)) return;
    const controller = new AbortController();
    windowControllers.current.set(code, controller);
    setWindowRequest(prev => ({ ...prev, [code]: { loading: true } }));
    try {
      await actions.fetchSchemeWindowHistory(code, { days: 14, force: true, signal: controller.signal });
      if (!controller.signal.aborted) setWindowRequest(prev => ({ ...prev, [code]: { loading: false } }));
    } catch (err) {
      if (!controller.signal.aborted) {
        setWindowRequest(prev => ({ ...prev, [code]: { error: err.message || '14-day NAV history unavailable' } }));
      }
    } finally {
      if (windowControllers.current.get(code) === controller) windowControllers.current.delete(code);
    }
  }, [actions]);

  useEffect(() => {
    const controllers = windowControllers.current;
    return () => {
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
    };
  }, []);

  const renderWindowHistory = (code) => {
    const request = windowRequest[code] || {};
    const windowHist = state.windowHistoryByCode?.[code];
    const range = fundNavDateWindow();
    const isCurrentRange = windowHist?.windowStart === range.windowStart && windowHist?.windowEnd === range.windowEnd;
    const rows = windowHist?.observations || [];
    const latest = rows.at(-1);
    return (
      <div className="nw-deck__links-panel">
        <p className="nw-deck__note">
          {latest ? `Latest window observation: ₹${latest.nav} (${latest.date}).`
            : 'Fetch 14 calendar days of dated NAV observations from MFapi.'}
        </p>
        {request.error && <p role="alert" className="portfolio-alert portfolio-alert-error">{request.error}</p>}
        {latest && (
          <>
            <p className="nw-deck__note">
              {isCurrentRange ? 'Loaded' : 'Previous window:'} {rows.length} NAV point(s) ({windowHist.windowStart} → {windowHist.windowEnd})
            </p>
            <ul aria-label="Dated NAV observations" className="nw-deck__note">
              {rows.slice().reverse().map(pt => (
                <li key={pt.date}><time dateTime={pt.date}>{pt.date}</time>: ₹{pt.nav.toFixed(4)}</li>
              ))}
            </ul>
          </>
        )}
        <button type="button" className="nw-btn nw-btn--primary" disabled={request.loading}
          onClick={() => loadWindowHistory(code)}>
          {request.loading ? 'Fetching 14d Window…' : 'Fetch 14d Window History'}
        </button>
      </div>
    );
  };

  useEffect(() => {
    if (activeTab === 'RESEARCH' && selectedResearchCode) {
      loadActiveHistory(selectedResearchCode);
    }
  }, [activeTab, selectedResearchCode, loadActiveHistory]);

  // Active researched scheme data
  const currentHistory = state.historyCache[selectedResearchCode];

  // Compute live financial analytics for active scheme
  const analytics = useMemo(() => {
    if (!currentHistory || !Array.isArray(currentHistory.observations) || currentHistory.observations.length < 2) {
      return null;
    }
    const obs = currentHistory.observations;
    const trailing = calculateTrailingReturns(obs);
    const mdd = calculateMaxDrawdown(obs);
    const vol = calculateAnnualizedVolatility(obs);

    return { trailing, mdd, vol };
  }, [currentHistory]);

  const {master:instrumentMaster} = useInstrumentMaster();
  const localSuggestions = useMemo(() => {
    if (activeTab !== 'SEARCH') return [];
    return searchLocalFundSuggestions(searchQuery, {
      savedCodes: state.savedCodes,
      historyCache: state.historyCache,
      newestKnownNav: (code) => actions.newestKnownNav(code),
      limit: 8, instrumentMaster,
    });
  }, [activeTab, searchQuery, state.savedCodes, state.historyCache, actions, instrumentMaster]);

  const filteredLocalSuggestions = useMemo(() => {
    if (searchResults.length === 0) return localSuggestions;
    const liveCodes = new Set(searchResults.map((row) => String(row.schemeCode)));
    return localSuggestions.filter((item) => !liveCodes.has(String(item.schemeCode)));
  }, [localSuggestions, searchResults]);

  const triggerImmediateSearch = useCallback(() => {
    if (searchQuery.trim().length < 3) return;
    immediateSearchRef.current = true;
    setSearchAttempt((n) => n + 1);
  }, [searchQuery]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    triggerImmediateSearch();
  };

  // Debounced / explicit MFapi scheme search
  useEffect(() => {
    if (activeTab !== 'SEARCH' || searchQuery.trim().length < 3) {
      setSearchResults([]);
      setSearchError(null);
      setSearchBusy(false);
      return;
    }

    const controller = new AbortController();
    setSearchResults([]);
    setSearchError(null);
    const delayMs = immediateSearchRef.current ? 0 : 300;
    immediateSearchRef.current = false;

    const timer = setTimeout(async () => {
      const requestedAt = Date.now();
      setSearchBusy(true);
      setSearchError(null);
      try {
        const rows = await fundClient.searchFunds(searchQuery, {
          signal: controller.signal,
          timeoutMs: 8000,
        });
        if (!controller.signal.aborted) {
          recordMarketSourceObservation({
            sourceId: 'mfapi',
            state: rows.length > 0 ? 'UNVERIFIED' : 'NO_RESULTS',
            requestedAt,
            sourceUrl: `https://api.mfapi.in/mf/search?q=${encodeURIComponent(searchQuery.trim().slice(0, 120))}`
          });
          setSearchResults(rows);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          recordMarketSourceFailure('mfapi', err, requestedAt);
          setSearchError(err.message || 'Search failed');
        }
      } finally {
        if (!controller.signal.aborted) setSearchBusy(false);
      }
    }, delayMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, activeTab, searchAttempt]);

  const handleSaveCode = (code) => {
    finishMarketWrite(actions.runOwnedSavedMutation(()=>actions.saveFund(code)),res=>{if(!res.ok)alert(res.error);});
  };

  const handleInspectScheme = (code) => {
    setSelectedResearchCode(code);
    setActiveTab('RESEARCH');
  };

  const handleRefreshAll = () => {
    actions.batchFetchSaved(null, { force: true });
  };

  const handleExportCsv = () => {
    const csv = actions.exportCsv();
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mutual_funds_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const json = actions.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mutual_funds_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="funds-workspace">
      {/* Top Header Bar */}
      <div className="funds-header">
        <div className="funds-title-group">
          <div className="funds-title-row">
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
            <h2 className="funds-title">Mutual Funds Desk</h2>
            <span className="funds-count-badge">
              {state.savedCodes.length} / 12 Saved Schemes
            </span>
          </div>
          <span className="funds-subtitle">
            Direct on-demand NAV acquisition, 365.25-day CAGR analytics, and multi-scheme comparison.
          </span>
        </div>

        <div className="funds-header-actions">
          <button
            type="button"
            className="portfolio-btn portfolio-btn-secondary"
            onClick={handleExportJson}
            title="Full JSON backup including history cache"
          >
            Backup JSON
          </button>
          <button
            type="button"
            className="portfolio-btn portfolio-btn-secondary"
            onClick={handleExportCsv}
            title="Export saved funds CSV"
          >
            Export CSV
          </button>
          {state.savedCodes.length >= 2 && (
            <button
              type="button"
              className="portfolio-btn portfolio-btn-outline"
              onClick={() => setIsCompareOpen(true)}
            >
              Compare Funds
            </button>
          )}
          <button
            type="button"
            className="portfolio-btn portfolio-btn-primary"
            onClick={() => setActiveTab('SEARCH')}
          >
            + Find Fund
          </button>
        </div>
      </div>

      {/* Regulatory / AMFI Source Notice */}
      <div className="funds-disclaimer-banner" role="note">
        Reported NAVs are published by AMFI and fetched on demand via MFapi.{' '}
        <a href={OPEN_SOURCE_REFERENCE_LINKS.amfiNAV} target="_blank" rel="noopener noreferrer">Official AMFI NAVs</a>
      </div>

      {/* Cooldown or Storage Warnings */}
      {fundClient.isCoolingDown() && (
        <div className="portfolio-alert portfolio-alert-warning" role="alert">
          Provider rate limit reached. Local cooldown active for {fundClient.getCooldownRemainingSeconds()}s. Existing cached NAVs remain available.
        </div>
      )}
      {state.storageWarning && (
        <div className="portfolio-alert portfolio-alert-warning" role="alert">
          {state.storageWarning}
        </div>
      )}

      {/* Tab Navigation */}
      <div className="portfolio-tabs-bar">
        <button
          type="button"
          className={`portfolio-tab-btn ${activeTab === 'SAVED' ? 'active' : ''}`}
          onClick={() => setActiveTab('SAVED')}
        >
          My Saved Funds ({state.savedCodes.length})
        </button>
        <button
          type="button"
          className={`portfolio-tab-btn ${activeTab === 'RESEARCH' ? 'active' : ''}`}
          onClick={() => setActiveTab('RESEARCH')}
          disabled={!selectedResearchCode}
        >
          Scheme Research {selectedResearchCode ? `(${selectedResearchCode})` : ''}
        </button>
        <button
          type="button"
          className={`portfolio-tab-btn ${activeTab === 'SEARCH' ? 'active' : ''}`}
          onClick={() => setActiveTab('SEARCH')}
        >
          Find a Fund
        </button>
      </div>

      {/* TAB 1: SAVED FUNDS */}
      {activeTab === 'SAVED' && (
        <div className="funds-tab-content">
          <div className="funds-toolbar">
            <span className="toolbar-info">
              Saved schemes ({state.savedCodes.length} / 12). Changes persist to <code>newsapp.market-saved-funds.v1</code>.
            </span>
            {state.savedCodes.length > 0 && (
              <button
                type="button"
                className="portfolio-btn portfolio-btn-secondary btn-sm"
                onClick={handleRefreshAll}
              >
                Refresh All NAVs
              </button>
            )}
          </div>

          {state.savedCodes.length === 0 ? (
            <div className="funds-empty-and-benchmarks">
              <div className="portfolio-empty-state" style={{ marginBottom: '24px' }}>
                <h4>No saved funds</h4>
                <p>Search by fund house or exact scheme name to verify its code and track up to 12 schemes.</p>
                <button
                  type="button"
                  className="portfolio-btn portfolio-btn-primary"
                  onClick={() => setActiveTab('SEARCH')}
                >
                  Search Schemes →
                </button>
              </div>


            </div>
          ) : (
            <div className="portfolio-table-container">
              <table className="portfolio-table" aria-label="Saved mutual funds table">
                <thead>
                  <tr>
                    <th>Scheme Code & Name</th>
                    <th className="num">Latest reported NAV</th>
                    <th>NAV date</th>
                    <th>Status / Source</th>
                    <th className="actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {state.savedCodes.map((code) => {
                    const status = state.navByCode[code];
                    const known = actions.newestKnownNav(code);
                    const observation = describeFundNav(code, known, status?.status);
                    const checkedAt = formatMarketTimestamp(observation.checkedAt);
                    const isLoading = status?.status === 'loading';
                    const cadence = observation.value === null
                      ? CADENCE_TYPES.UNAVAILABLE
                      : (known?.deliveryTier === 2 || observation.retained)
                        ? CADENCE_TYPES.LAST_TRADED
                        : CADENCE_TYPES.EOD;

                    return (
                      <tr key={code}>
                        <td>
                          <div className="scheme-name-cell">
                            <span className="instrument-key-badge font-mono">{code}</span>
                            <strong>{known?.schemeName || `Scheme ${code}`}</strong>
                            <div className="text-muted"><small>{known?.category || 'Mutual Fund'}</small></div>
                          </div>
                        </td>
                        <td className="num font-mono">
                          {observation.value !== null ? `₹${observation.value.toFixed(2)}` : '—'}
                        </td>
                        <td className="font-mono">
                          {observation.date ? <time dateTime={observation.date}>{observation.date}</time> : '—'}
                        </td>
                        <td>
                          <span className={`portfolio-badge ${observation.retained || observation.check ? 'badge-warning' : 'badge-neutral'}`}>
                            {isLoading && observation.value === null ? observation.check
                              : observation.status + (observation.check ? ' · ' + observation.check : '')}
                          </span>
                          {observation.source && <div><small>{observation.source}{checkedAt && ' · Last successful check ' + checkedAt}</small></div>}
                        </td>
                        <td className="actions">
                          <div className="action-buttons-wrap">
                            <button
                              type="button"
                              className="portfolio-btn portfolio-btn-secondary btn-xs"
                              onClick={() => handleInspectScheme(code)}
                              title="Inspect NAV trajectory and CAGR analytics"
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              className="portfolio-btn portfolio-btn-secondary btn-xs"
                              onClick={() => actions.fetchSchemeNav(code, { force: true }).catch(() => {
                                // The fund store exposes the failed refresh state.
                              })}
                              title="Force fresh network check"
                            >
                              Refresh
                            </button>
                            <ObservationCadenceBadge
                              cadence={cadence}
                              tier={known?.deliveryTier || (observation.retained ? 3 : 1)}
                              totalTiers={4}
                              compact
                            />
                            <button
                              type="button"
                              className="portfolio-btn portfolio-btn-danger btn-xs"
                              onClick={() => actions.runOwnedSavedMutation(()=>actions.removeFund(code))}
                              title="Remove from saved funds"
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {state.savedCodes.length > 0 && (() => {
            const deckCode = state.savedCodes.includes(state.selectedCode) ? state.selectedCode : state.savedCodes[0];
            const deckKnown = actions.newestKnownNav(deckCode);
            const deckObs = describeFundNav(deckCode, deckKnown, state.navByCode[deckCode]?.status);
            const deckName = deckKnown?.schemeName || `Scheme ${deckCode}`;

            return (
              <div className="nw-funds-deck-wrap">
                {state.savedCodes.length > 1 && (
                  <div className="funds-toolbar" style={{ marginBottom: 8 }}>
                    <label htmlFor="funds-deck-scheme-select" className="toolbar-info">
                      Inspect sources for saved scheme:
                    </label>
                    <select
                      id="funds-deck-scheme-select"
                      className="portfolio-input input-sm"
                      value={deckCode}
                      onChange={e => actions.selectFund(e.target.value)}
                    >
                      {state.savedCodes.map((c) => (
                        <option key={c} value={c}>
                          {actions.newestKnownNav(c)?.schemeName || `Scheme ${c}`} ({c})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <MultiTierDeck
                  key={`saved-fund-deck-${deckCode}`}
                  title="Mutual Fund Verified Sources"
                  subtitle="MFapi /latest EOD → MFapi 14-day window Last Traded → Plenitude Fund Widget → 7-day Cache & AMFI"
                  compact
                  tiers={[
                    {
                      id: `fund-mfapi-latest-${deckCode}`,
                      label: 'MFapi /latest NAV',
                      shortLabel: 'MFapi /latest',
                      publisher: 'MFapi (AMFI Mirror)',
                      kind: 'custom',
                      cadence: (() => {
                        if (deckObs.value === null) return CADENCE_TYPES.UNAVAILABLE;
                        return deckKnown?.deliveryTier === 2 || deckObs.retained ? CADENCE_TYPES.LAST_TRADED : CADENCE_TYPES.EOD;
                      })(),
                      render: ({ stepToNextFallback }) => (
                        <div className="nw-deck__links-panel">
                          <p className="nw-deck__note">
                            <strong>AMFI Code {deckCode}:</strong>{' '}
                            {deckObs.value !== null
                              ? `₹${deckObs.value.toFixed(4)} (${deckObs.date || 'dated'} · ${deckKnown?.deliveryTier === 2 ? '14d window source' : deckObs.retained ? 'Retained NAV' : 'MFapi /latest'})`
                              : 'Not fetched yet — click Fetch MFapi /latest or switch sources.'}
                          </p>
                          <div className="nw-link-pills">
                            <button
                              type="button"
                              className="nw-btn nw-btn--primary"
                              onClick={() => actions.fetchSchemeNav(deckCode, { force: true }).catch(() => {})}
                            >
                              Fetch MFapi /latest
                            </button>
                            <button
                              type="button"
                              className="nw-btn nw-btn--secondary"
                              onClick={() => actions.hydrateSavedFunds?.().catch(() => {})}
                            >
                              Hydrate All Saved ({state.savedCodes.length})
                            </button>
                            <button
                              type="button"
                              className="nw-btn nw-btn--ghost"
                              onClick={stepToNextFallback}
                            >
                              Try Next Tier →
                            </button>
                          </div>
                        </div>
                      ),
                    },
                    {
                      id: `fund-mfapi-window-${deckCode}`,
                      label: 'MFapi 14-Day History Window',
                      shortLabel: '14d Window NAV',
                      publisher: 'MFapi Windowed Series',
                      kind: 'custom',
                      cadence: state.windowHistoryByCode?.[deckCode] ? CADENCE_TYPES.EOD : CADENCE_TYPES.UNAVAILABLE,
                      render: () => renderWindowHistory(deckCode),
                    },
                    {
                      id: `fund-plenitude-${deckCode}`,
                      sourceId: 'plenitude-nse-indices',
                      label: `Plenitude Fund (${deckCode})`,
                      shortLabel: 'Plenitude Fund',
                      publisher: 'Plenitude Connect',
                      kind: 'plenitude',
                      cadence: CADENCE_TYPES.HOSTED,
                      frameHeight: 340,
                      frameTitle: `Mutual Fund ${deckCode} from Plenitude Connect`,
                      disclaimer: 'Hosted AMFI fund summary widget (requires Live Feeds on)',
                      instrument: {
                        type: 'FUND',
                        instrumentId: `FUND:${deckCode}`,
                        currency: 'INR',
                        displayName: deckName,
                      },
                      buildUrl: (look) =>
                        getPlenitudeWidgetUrl('fund', { code: deckCode }, look, {
                          type: 'FUND',
                          instrumentId: `FUND:${deckCode}`,
                          currency: 'INR',
                          displayName: deckName,
                        }),
                    },
                    {
                      id: `fund-official-amfi-${deckCode}`,
                      label: '7-Day Local Cache & AMFI',
                      shortLabel: 'Cache & AMFI',
                      publisher: 'AMFI India',
                      kind: 'links',
                      cadence: CADENCE_TYPES.LAST_TRADED,
                      description: 'Retains locally cached NAV observations up to 7 days and links to official AMFI NAV bulletins.',
                      links: [
                        { label: 'AMFI Daily NAV Portal', href: 'https://www.amfiindia.com/net-asset-value/nav-history' },
                        { label: 'MFapi Raw JSON', href: `https://api.mfapi.in/mf/${encodeURIComponent(deckCode)}/latest` },
                      ],
                    },
                  ]}
                />
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 2: SCHEME RESEARCH & ANALYTICS */}
      {activeTab === 'RESEARCH' && selectedResearchCode && (
        <div className="funds-tab-content">
          {!currentHistory && (
            <div className="fund-research-header-card" data-testid="selected-scheme-banner">
              <div className="research-title-col">
                <div className="scheme-tag-row">
                  <span className="instrument-key-badge font-mono">FUND:{selectedResearchCode}</span>
                  <span className="badge-tag tag-neutral">Scheme {selectedResearchCode}</span>
                </div>
                <h3 className="research-scheme-name">
                  {actions.newestKnownNav(selectedResearchCode)?.schemeName || `AMFI Scheme ${selectedResearchCode}`}
                </h3>
              </div>
              <div className="research-actions-col">
                <button
                  type="button"
                  className="portfolio-btn portfolio-btn-secondary btn-sm"
                  onClick={() => loadActiveHistory(selectedResearchCode, true)}
                >
                  Retry History Load
                </button>
              </div>
            </div>
          )}
          {historyLoading && (
            <div className="fund-loading-status" role="status">
              Loading historical series for scheme {selectedResearchCode}…
            </div>
          )}
          {historyError && (
            <div className="portfolio-alert portfolio-alert-error" role="alert">
              {historyError}
            </div>
          )}

          {currentHistory && (
            <>
              {/* Scheme Metadata Card */}
              <div className="fund-research-header-card">
                <div className="research-title-col">
                  <div className="scheme-tag-row">
                    <span className="instrument-key-badge font-mono">{currentHistory.schemeCode}</span>
                    {currentHistory.fundHouse && (
                      <span className="badge-tag tag-neutral">{currentHistory.fundHouse}</span>
                    )}
                  </div>
                  <h3 className="research-scheme-name">{currentHistory.schemeName}</h3>
                  <div className="research-subtext">
                    Category: <strong>{currentHistory.category}</strong> · Type: {currentHistory.schemeType}{' '}
                    <ObservationCadenceBadge cadence={CADENCE_TYPES.EOD} compact sourceLabel="MFapi AMFI EOD" />
                  </div>
                </div>

                <div className="research-actions-col">
                  <button
                    type="button"
                    className="portfolio-btn portfolio-btn-outline btn-sm"
                    onClick={() => setIsSipOpen(true)}
                  >
                    Simulate SIP
                  </button>
                  <button
                    type="button"
                    className="portfolio-btn portfolio-btn-secondary btn-sm"
                    onClick={() => loadActiveHistory(selectedResearchCode, true)}
                  >
                    Refresh History
                  </button>
                </div>
              </div>

              {/* IDCW Distribution Exclusion Notice */}
              {currentHistory.isIdcw && (
                <div className="portfolio-alert portfolio-alert-info">
                  <strong>IDCW Distribution Notice:</strong> This scheme operates under the Income Distribution cum Capital Withdrawal (IDCW) option.
                  Historical changes represent NAV price variation only and exclude cash payouts or dividend reinvestments.
                </div>
              )}

              {/* SVG Trajectory Chart */}
              <FundNavChart
                observations={currentHistory.observations}
                activeRange={historyRange}
                onRangeChange={(range) => setHistoryRange(range)}
              />

              <details><summary>NAV research indicators</summary>
                <FundHistoryIndicators history={currentHistory}/>
              </details>
              <MultiTierDeck
                key={`research-fund-deck-${selectedResearchCode}`}
                title={`${currentHistory.schemeName} · Verified Sources`}
                subtitle="MFapi /latest → 14d Window → Plenitude Fund Widget → Official AMFI"
                compact
                tiers={[
                  {
                    id: `research-mfapi-latest-${selectedResearchCode}`,
                    label: 'MFapi /latest NAV',
                    shortLabel: 'MFapi /latest',
                    publisher: 'MFapi',
                    kind: 'custom',
                    cadence: CADENCE_TYPES.EOD,
                    render: () => {
                      const known = actions.newestKnownNav(selectedResearchCode);
                      const obs = describeFundNav(selectedResearchCode, known, state.navByCode[selectedResearchCode]?.status);
                      return (
                        <div className="nw-deck__links-panel">
                          <p className="nw-deck__note">
                            Latest NAV: {obs.value !== null ? `₹${obs.value.toFixed(4)} as of ${obs.date || 'reported date'}` : 'Click to check latest AMFI EOD NAV.'}
                          </p>
                          <div className="nw-link-pills">
                            <button
                              type="button"
                              className="nw-btn nw-btn--primary"
                              onClick={() => actions.fetchSchemeNav(selectedResearchCode, { force: true }).catch(() => {})}
                            >
                              Check /latest NAV
                            </button>
                          </div>
                        </div>
                      );
                    },
                  },
                  {
                    id: `research-mfapi-window-${selectedResearchCode}`,
                    label: 'MFapi 14-Day History Window',
                    shortLabel: '14d Window NAV',
                    publisher: 'MFapi',
                    kind: 'custom',
                    cadence: state.windowHistoryByCode?.[selectedResearchCode] ? CADENCE_TYPES.EOD : CADENCE_TYPES.UNAVAILABLE,
                    render: () => renderWindowHistory(selectedResearchCode),
                  },
                  {
                    id: `research-plenitude-fund-${selectedResearchCode}`,
                    sourceId: 'plenitude-nse-indices',
                    label: 'Plenitude Fund Card',
                    shortLabel: 'Plenitude Fund',
                    publisher: 'Plenitude Connect',
                    kind: 'plenitude',
                    cadence: CADENCE_TYPES.HOSTED,
                    frameHeight: 340,
                    frameTitle: `${currentHistory.schemeName} from Plenitude Connect`,
                    instrument: {
                      type: 'FUND',
                      instrumentId: `FUND:${selectedResearchCode}`,
                      currency: 'INR',
                      displayName: currentHistory.schemeName,
                    },
                    buildUrl: (look) =>
                      getPlenitudeWidgetUrl('fund', { code: selectedResearchCode }, look, {
                        type: 'FUND',
                        instrumentId: `FUND:${selectedResearchCode}`,
                        currency: 'INR',
                        displayName: currentHistory.schemeName,
                      }),
                  },
                  {
                    id: `research-amfi-${selectedResearchCode}`,
                    label: 'Official AMFI Portal',
                    shortLabel: 'AMFI Official',
                    publisher: 'AMFI India',
                    kind: 'links',
                    cadence: CADENCE_TYPES.LAST_TRADED,
                    links: [
                      { label: 'AMFI NAV History', href: 'https://www.amfiindia.com/net-asset-value/nav-history' },
                      { label: 'MFapi Endpoint', href: `https://api.mfapi.in/mf/${encodeURIComponent(selectedResearchCode)}` },
                    ],
                  },
                ]}
              />

              {/* Trailing Returns & Risk Metrics Grid */}
              {analytics && (
                <div className="portfolio-metrics-grid">
                  <div className="portfolio-metric-card">
                    <span className="metric-title">1 Year Return</span>
                    <span className={`metric-value ${analytics.trailing['1Y'].available ? (analytics.trailing['1Y'].returnPercent >= 0 ? 'profit' : 'loss') : 'unavailable'}`}>
                      {analytics.trailing['1Y'].available ? `${analytics.trailing['1Y'].returnPercent >= 0 ? '+' : ''}${analytics.trailing['1Y'].returnPercent.toFixed(2)}%` : 'Unavailable'}
                    </span>
                    <span className="metric-subtext">Point-to-point simple return</span>
                  </div>

                  <div className="portfolio-metric-card">
                    <span className="metric-title" title="Annualized compound growth using 365.25-day convention">
                      3 Year CAGR
                    </span>
                    <span className={`metric-value ${analytics.trailing['3Y'].available ? (analytics.trailing['3Y'].returnPercent >= 0 ? 'profit' : 'loss') : 'unavailable'}`}>
                      {analytics.trailing['3Y'].available ? `${analytics.trailing['3Y'].returnPercent >= 0 ? '+' : ''}${analytics.trailing['3Y'].returnPercent.toFixed(2)}%` : 'Unavailable'}
                    </span>
                    <span className="metric-subtext">Annualized CAGR (365.25 d/yr)</span>
                  </div>

                  <div className="portfolio-metric-card">
                    <span className="metric-title" title="Annualized compound growth using 365.25-day convention">
                      5 Year CAGR
                    </span>
                    <span className={`metric-value ${analytics.trailing['5Y'].available ? (analytics.trailing['5Y'].returnPercent >= 0 ? 'profit' : 'loss') : 'unavailable'}`}>
                      {analytics.trailing['5Y'].available ? `${analytics.trailing['5Y'].returnPercent >= 0 ? '+' : ''}${analytics.trailing['5Y'].returnPercent.toFixed(2)}%` : 'Unavailable'}
                    </span>
                    <span className="metric-subtext">Annualized CAGR (365.25 d/yr)</span>
                  </div>

                  <div className="portfolio-metric-card">
                    <span className="metric-title" title="CAGR across retained observations window">
                      Available-Period CAGR
                    </span>
                    <span className={`metric-value ${analytics.trailing['ALL'].available ? (analytics.trailing['ALL'].returnPercent >= 0 ? 'profit' : 'loss') : 'unavailable'}`}>
                      {analytics.trailing['ALL'].available ? `${analytics.trailing['ALL'].returnPercent >= 0 ? '+' : ''}${analytics.trailing['ALL'].returnPercent.toFixed(2)}%` : 'Unavailable'}
                    </span>
                    <span className="metric-subtext">
                      {analytics.trailing['ALL'].startDate} → {analytics.trailing['ALL'].endDate}
                    </span>
                  </div>

                  <div className="portfolio-metric-card">
                    <span className="metric-title">Maximum Drawdown</span>
                    <span className="metric-value loss">
                      {analytics.mdd.mddPercent.toFixed(2)}%
                    </span>
                    <span className="metric-subtext">Peak to trough drop</span>
                  </div>

                  <div className="portfolio-metric-card">
                    <span className="metric-title" title="Sample standard deviation scaled by sqrt(252)">
                      NAV Volatility
                    </span>
                    <span className="metric-value">
                      {analytics.vol.available ? `${analytics.vol.volatilityPercent.toFixed(2)}%` : '—'}
                    </span>
                    <span className="metric-subtext">Annualized (√252, gap-filtered)</span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: SEARCH */}
      {activeTab === 'SEARCH' && (
        <div className="funds-tab-content">
          <form className="fund-search-bar" onSubmit={handleSearchSubmit}>
            <label htmlFor="fund-search-input" className="sr-only">Search Schemes</label>
            <div className="fund-search-input-wrap">
              <input
                id="fund-search-input"
                type="text"
                className="portfolio-input fund-search-input"
                placeholder="Search scheme name or fund house (e.g. Parag Parikh, HDFC Large Cap)…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoFocus
              />
              {searchBusy && <span className="search-spinner" role="status">Searching…</span>}
            </div>
            <button
              type="submit"
              className="portfolio-btn portfolio-btn-primary fund-search-submit-btn"
              disabled={searchQuery.trim().length < 3 || searchBusy}
            >
              Search
            </button>
          </form>

          {searchError && (
            <div className="portfolio-alert portfolio-alert-error" role="alert">
              <div className="fund-search-error-row">
                <div>
                  <strong>Live MFapi search unavailable:</strong> {searchError}
                </div>
                <div className="action-buttons-wrap">
                  <button
                    type="button"
                    className="portfolio-btn portfolio-btn-secondary btn-xs"
                    onClick={triggerImmediateSearch}
                  >
                    Retry Search
                  </button>
                  <a
                    href={OPEN_SOURCE_REFERENCE_LINKS.amfiNAV}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="portfolio-btn portfolio-btn-secondary btn-xs"
                  >
                    Official AMFI NAVs ↗
                  </a>
                </div>
              </div>
            </div>
          )}

          {searchResults.length > 0 && (
            <div className="portfolio-table-container">
              <table className="portfolio-table" aria-label="Search results table">
                <thead>
                  <tr>
                    <th>Scheme Code</th>
                    <th>Scheme Name</th>
                    <th className="actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {searchResults.map((item) => {
                    const isSaved = state.savedCodes.includes(item.schemeCode);
                    return (
                      <tr key={item.schemeCode}>
                        <td className="font-mono">{item.schemeCode}</td>
                        <td><strong>{item.schemeName}</strong></td>
                        <td className="actions">
                          <div className="action-buttons-wrap">
                            <button
                              type="button"
                              className="portfolio-btn portfolio-btn-secondary btn-xs"
                              onClick={() => handleInspectScheme(item.schemeCode)}
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              className="portfolio-btn portfolio-btn-primary btn-xs"
                              onClick={() => handleSaveCode(item.schemeCode)}
                              disabled={isSaved || state.savedCodes.length >= 12}
                            >
                              {isSaved ? 'Saved' : '+ Save'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {searchQuery.trim().length >= 3 && !searchBusy && !searchError && searchResults.length === 0 && filteredLocalSuggestions.length === 0 && (
            <div className="portfolio-empty-state">
              <p>No mutual fund schemes match your query.</p>
            </div>
          )}

          {filteredLocalSuggestions.length > 0 && (
            <section className="fund-search-suggestions-panel" aria-label="Instant scheme suggestions">
              <div className="fund-search-suggestions-header">
                <strong>
                  {searchQuery.trim()
                    ? 'Instant matching scheme suggestions'
                    : 'Saved, cached & popular AMFI scheme directory'}
                </strong>
                <span className="fund-search-suggestions-hint">
                  Scheme identities only — NAVs fetch live from AMFI / MFapi when you Inspect or Save.
                </span>
              </div>
              <div className="portfolio-table-container">
                <table className="portfolio-table" aria-label="Instant fund suggestions table">
                  <thead>
                    <tr>
                      <th>Scheme Code</th>
                      <th>Scheme Name</th>
                      <th>Source</th>
                      <th className="actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLocalSuggestions.map((item) => {
                      const isSaved = state.savedCodes.includes(item.schemeCode);
                      const isSavedOrigin = item.origin === 'Saved / Cached';
                      return (
                        <tr key={item.schemeCode}>
                          <td className="font-mono">{item.schemeCode}</td>
                          <td><strong>{item.schemeName}</strong></td>
                          <td>
                            <span
                              className={`fund-origin-badge ${isSavedOrigin ? 'fund-origin-badge--saved' : ''}`}
                            >
                              {item.origin}
                            </span>
                          </td>
                          <td className="actions">
                            <div className="action-buttons-wrap">
                              <button
                                type="button"
                                className="portfolio-btn portfolio-btn-secondary btn-xs"
                                onClick={() => handleInspectScheme(item.schemeCode)}
                              >
                                Inspect
                              </button>
                              <button
                                type="button"
                                className="portfolio-btn portfolio-btn-primary btn-xs"
                                onClick={() => handleSaveCode(item.schemeCode)}
                                disabled={isSaved || state.savedCodes.length >= 12}
                              >
                                {isSaved ? 'Saved' : '+ Save'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Modals */}
      <FundCompareModal
        isOpen={isCompareOpen}
        onClose={() => setIsCompareOpen(false)}
        savedCodes={state.savedCodes}
        historyCache={state.historyCache}
        onFetchHistory={(code) => actions.fetchSchemeHistory(code)}
      />

      <FundSipModal
        isOpen={isSipOpen}
        onClose={() => setIsSipOpen(false)}
        selectedFund={currentHistory ? {
          schemeCode: currentHistory.schemeCode,
          schemeName: currentHistory.schemeName,
          trailingReturns: analytics?.trailing
        } : null}
      />
    </div>
  );
}

function FundHistoryIndicators({history}) {
  const today=usePortfolioMarketDay();
  const measured=useMemo(()=>{
    try {return navSeriesQuality(history.observations,{today});}
    catch(error){return {error:error.message};}
  },[history,today]);
  if(measured.error)return <p role="alert">{measured.error}</p>;
  return <ResearchIndicatorsPanel bars={measured.bars} quality={measured.quality} interval="1d" nav/>;
}
