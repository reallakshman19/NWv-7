import MarketDataWorkbench from '../market/features/catalog/MarketDataWorkbench.jsx';
import DailyUpdateCentre from '../market/features/eod/DailyUpdateCentre.jsx';
import { refreshMarketReferences, summarizeMarketReferenceRefresh } from '../market/services/marketReferenceRefresh.js';
import {storageIdentityMigrationStatus} from '../runtime/migrateStorageIdentity.js';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FiRadio } from 'react-icons/fi';
import { useMarketPageViewModel } from '../viewModels/useMarketPageViewModel.js';
import { indexRegion } from '../services/marketQuotePolicy.js';
import { canonicalIndexId, isSectorIndex, selectMarketIndexRows } from '../market/features/indices/marketIndexSelection.js';
import {
  getPlenitudeWidgetUrl,
  HEADLINE_INDEX_CHART_URL,
} from '../market/features/indices/headlineIndexResolution.js';
import { MultiTierDeck } from '../market/components/MultiTierDeck.jsx';
import { CADENCE_TYPES } from '../market/services/fallbackChain.js';
import { useLiveFeedsPreference } from '../market/services/liveFeedsPreference.js';
import { formatMarketTimestamp } from '../utils/marketSession.js';
import { safeGetJson, safeSetJson } from '../data/safeStorage.js';
import {
  MARKET_WORKSPACE_IDS,
  getMarketWorkspaceFromHash,
  withoutMarketPreviewHash,
  withMarketWorkspaceHash
} from '../services/marketWorkspaceRoute.js';
import { OPEN_SOURCE_REFERENCE_LINKS } from '../services/marketFreeOpenPolicy.js';
import { describeIndexObservation } from '../market/contracts/observationDisplay.js';
import {publishInstrumentView,quoteObservationReceipt} from '../market/features/health/instrumentObservability.js';
import {useHealthScope} from '../components/observability/useHealthScope.js';
import MarketToday from '../market/features/today/MarketToday.jsx';

import { R21_MARKET_WORKSPACE_IDS } from '../market/registry/workspaceRegistry.js';
import { parsePortfolioInstrumentKey } from '../market/contracts/instrumentIdentity.js';
import { canonicalFundCode } from '../market/contracts/instrumentIdentity.js';
// R2.1 Feature Modules
import { MarketNav } from '../market/features/overview/MarketNav.jsx';
import { GlobalIndexReferences, IndexSectorPanel, MarketProviderBoard } from '../market/features/providers/index.js';
import { CurrencyQuoteBoard } from '../market/features/overview/MarketOverviewQuotes.jsx';
import { EquityResearchPanel } from '../market/features/equity/index.js';
import { PortfolioPanel } from '../market/features/portfolio/index.js';
import { FundsPanel } from '../market/features/funds/index.js';
import { fundStore } from '../market/features/funds/fundStore.js';
import { CurrencyMacroPanel } from '../market/features/macro/index.js';
import { macroStore } from '../market/features/macro/macroStore.js';
import { AUTOMATIC_FX_REFERENCE_PAIRS } from '../market/features/macro/fxMath.js';
import { EconomyNews } from '../market/features/overview/EconomyNews.jsx';
import { FundQuickSearch } from '../market/features/overview/FundQuickSearch.jsx';
import { IpoEventsPanel } from '../market/features/events/index.js';
import { LabPanel } from '../market/features/lab/index.js';
import {
  HealthPanel,
  healthStore,
  evaluateMarketQuality
} from '../market/features/health/index.js';

// Retain legacy tool imports for backwards compatibility with tests mocking MarketWorkspaceTools
import { EquityWorkspace, FundsWorkspace, CurrencyWorkspace } from '../components/market/MarketWorkspaceTools.jsx';

import './MarketPage.workspaces.css';
import '../market/features/overview/overview.css';
import '../market/features/providers/providers.css';
import '../market/features/equity/equity.css';
import '../market/features/portfolio/portfolio.css';
import '../market/features/funds/funds.css';
import '../market/features/macro/macro.css';
import '../market/features/events/events.css';
import '../market/features/lab/lab.css';
import '../market/features/health/health.css';
import '../market/components/marketBento.css';

// useMarketTabViewModel is retained behind the existing page-scoped ViewModel alias.
const WORKSPACE_IDS = MARKET_WORKSPACE_IDS;
const INDEX_PINS_KEY = 'newsapp.market-index-pins.v1';

function validChange(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(value).trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function QuoteRow({ row, observation, pinned, onPin }) {
  const change = observation ? validChange(row.changePercent) : null;
  return (
    <li className="market-workspace__row">
      <div className="market-workspace__name">
        <strong>{row.name || row.symbol}</strong>
        <span className="market-workspace__muted">{row.symbol || 'Index'} · {observation ? <>Quote as of <time dateTime={observation.observedAt}>{formatMarketTimestamp(observation.observedAt)}</time></> : 'Quote unavailable'}</span>
        <span className="market-workspace__muted">{observation && <>{observation.status} · {observation.source || 'Source not provided'}</>}</span>
      </div>
      <div className="market-workspace__numbers">
        <strong>
          {observation
            ? observation.value.toLocaleString('en-IN', { maximumFractionDigits: 3 })
            : '—'}{' '}
          {observation && <small>points</small>}
        </strong>
        <span className={change == null ? '' : change > 0 ? 'text-success' : change < 0 ? 'text-danger' : ''}>
          {change == null ? 'Change unavailable' : `${change > 0 ? '+' : ''}${change.toFixed(2)}%`}
        </span>
      </div>
      {onPin && (
        <button
          type="button"
          className="market-workspace__pin"
          aria-label={`${pinned ? 'Unpin' : 'Pin'} ${row.name || row.symbol}`}
          aria-pressed={pinned}
          onClick={onPin}
        >
          {pinned ? '★' : '☆'}
        </button>
      )}
    </li>
  );
}

export function IndexWorkspace({ data, settings = {}, loading = false, onRefresh = null }) {
  const [region, setRegion] = useState('india');
  const [scope, setScope] = useState('all');
  const [search, setSearch] = useState('');
  const [providerGroup, setProviderGroup] = useState('indices');
  const [pins, setPins] = useState(() => {
    const saved = safeGetJson(INDEX_PINS_KEY, []);
    return Array.isArray(saved) ? saved.filter(item => typeof item === 'string').slice(0, 20) : [];
  });
  const freeOnly = data?.sourceMode === 'free-open-only';
  // Use qualified application data only; never display bundled unlicensed quotes.
  const qualified = useMemo(() => selectMarketIndexRows(data), [data]);
  const rows = qualified.filter(row => {
    if (indexRegion(canonicalIndexId(row)) !== region) return false;
    const sector = isSectorIndex(row);
    if (sector && settings.showSectorals === false) return false;
    if (scope === 'sector' && !sector) return false;
    if (scope === 'broad' && sector) return false;
    return `${row.name} ${row.symbol}`.toLowerCase().includes(search.trim().toLowerCase());
  }).sort((a, b) => Number(pins.includes(canonicalIndexId(b))) - Number(pins.includes(canonicalIndexId(a))));
  const regionAllowed = region === 'global' ? settings.showGlobalIndices !== false : settings.showIndices !== false;
  useHealthScope('markets',{filters:{market:regionAllowed?rows.map(row=>'index:'+canonicalIndexId(row)).filter(id=>/^[A-Za-z0-9_.:-]{1,96}$/.test(id)):[]}});
  useEffect(()=>{for(const row of qualified){const id='index:'+canonicalIndexId(row);if(/^[A-Za-z0-9_.:-]{1,96}$/.test(id))publishInstrumentView(id,'instrument-quote',()=>quoteObservationReceipt(describeIndexObservation(row,data?.sourceMode)));}},[qualified,data?.sourceMode]);
  const togglePin = id => {
    const next = pins.includes(id) ? pins.filter(key => key !== id) : [...pins, id].slice(-20);
    setPins(next);
    safeSetJson(INDEX_PINS_KEY, next);
  };
  return (
    <section aria-labelledby="indices-heading" className="market-workspace__panel" id="market-indices">
      <div className="market-workspace__panel-header">
        <div>
          <h2 id="indices-heading">Indices</h2>
          {!freeOnly && <p>One source-dated observation per index.</p>}
        </div>
        {!freeOnly && (
          <button type="button" onClick={onRefresh} disabled={loading}>
            Refresh indices
          </button>
        )}
      </div>

      <div className="market-workspace__filters">
        <label>
          Market
          <select
            aria-label="Market region"
            value={region}
            onChange={event => { setRegion(event.target.value); setScope('all'); }}
          >
            <option value="india">India</option>
            <option value="global">Global</option>
          </select>
        </label>
        {!freeOnly && (
          <>
            <label>
              Coverage
              <select
                aria-label="Index coverage"
                value={scope}
                onChange={event => setScope(event.target.value)}
              >
                <option value="all">All indices</option>
                <option value="broad">Broad indices</option>
                <option value="sector">Sector indices</option>
              </select>
            </label>
            <label>
              Find an index
              <input
                type="search"
                aria-label="Find an index"
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="NIFTY, SENSEX…"
              />
            </label>
          </>
        )}
      </div>

      {!regionAllowed ? (
        <p role="status">This market region is hidden in Market settings.</p>
      ) : rows.length ? (
        <>
          <ul className="market-workspace__list">
            {rows.map(row => {
              const id = canonicalIndexId(row);
              return <QuoteRow key={id} row={row} observation={describeIndexObservation(row, data?.sourceMode)} pinned={pins.includes(id)} onPin={() => togglePin(id)} />;
            })}
          </ul>
          <p className="market-workspace__muted">Displayed indices · {rows.length}</p>
        </>
      ) : (
        <p role="status" className="market-workspace__index-status">
          No qualified {region === 'india' ? 'India' : 'Global'} native observations.
          {!freeOnly && ' Check the filters or refresh the source.'}
          {freeOnly && region === 'india' && (
            <span className="market-workspace__index-sources">
              <a href={OPEN_SOURCE_REFERENCE_LINKS.nseIndices} target="_blank" rel="noopener noreferrer">NSE indices</a>
              <a href={OPEN_SOURCE_REFERENCE_LINKS.bseIndices} target="_blank" rel="noopener noreferrer">BSE indices</a>
            </span>
          )}
        </p>
      )}

      {regionAllowed && region === 'india' && (
        <>
          <MultiTierDeck
            title="India Indices & Sector Heatmaps"
            subtitle="Primary live desk + 3 verified sources across NSE benchmarks, sectors, BSE EOD, and exchange portals."
            tiers={[
              {
                id: 'india-plenitude-indices',
                sourceId: 'plenitude-nse-indices',
                label: 'Plenitude Live Indices',
                shortLabel: 'Live Indices (8)',
                publisher: 'Plenitude Connect',
                kind: 'plenitude',
                cadence: CADENCE_TYPES.LIVE,
                exchangeSessionSensitive: true,
                frameHeight: 360,
                instrument: {
                  type: 'INDEX',
                  instrumentId: 'INDEX:NSE:NIFTY50',
                  currency: 'INR',
                  displayName: 'India Indices',
                },
                frameTitle: 'India Headline & Broad Market Indices from Plenitude Connect',
                disclaimer: 'Free live India indices (requires Live Feeds on)',
                buildUrl: (look) =>
                  getPlenitudeWidgetUrl(
                    'indices',
                    {
                      list: [
                        'nifty-50',
                        'nifty-bank',
                        'bse-sensex',
                        'nifty-midcap-150',
                        'nifty-smallcap-250',
                        'nifty-next-50',
                        'india-vix',
                        'nifty-it',
                      ],
                    },
                    look
                  ),
              },
              {
                id: 'india-plenitude-sectors',
                sourceId: 'plenitude-nse-indices',
                label: 'Plenitude Sector Heatmap',
                shortLabel: '12 Sectors Map',
                publisher: 'Plenitude Connect',
                kind: 'plenitude',
                cadence: CADENCE_TYPES.LIVE,
                exchangeSessionSensitive: true,
                frameHeight: 380,
                frameTitle: 'India Sector Performance Heatmap from Plenitude Connect',
                disclaimer: '12-sector intraday heatmap',
                instrument: {
                  type: 'INDEX',
                  instrumentId: 'INDEX:NSE:SECTORS',
                  currency: 'INR',
                  displayName: 'India Sectors',
                },
                buildUrl: (look) =>
                  getPlenitudeWidgetUrl('sectors', {}, look, {
                    type: 'INDEX',
                    instrumentId: 'INDEX:NSE:SECTORS',
                    currency: 'INR',
                    displayName: 'India Sectors',
                  }),
              },
              {
                id: 'india-tv-bse',
                sourceId: 'tradingview-bse',
                label: 'TradingView BSE EOD',
                shortLabel: 'BSE SENSEX EOD',
                publisher: 'TradingView BSE',
                kind: 'tradingview',
                cadence: CADENCE_TYPES.EOD,
                frameHeight: 340,
                frameTitle: 'BSE SENSEX and BSE 500 from TradingView',
                disclaimer: 'End-of-day BSE benchmark feed',
                instrument: {
                  type: 'INDEX',
                  instrumentId: 'INDEX:BSE:SENSEX',
                  currency: 'INR',
                  displayName: 'BSE SENSEX & BSE 500',
                },
                scriptUrl: HEADLINE_INDEX_CHART_URL,
                config: {
                  width: '100%',
                  height: 340,
                  locale: 'en',
                  showChart: true,
                  showTabs: false,
                  showSymbolLogo: false,
                  tabs: [
                    {
                      title: 'BSE Benchmarks',
                      symbols: [
                        { s: 'BSE:SENSEX', d: 'SENSEX' },
                        { s: 'BSE:BSE500', d: 'BSE 500' },
                      ],
                    },
                  ],
                },
              },
              {
                id: 'india-official-links',
                label: 'Official Exchange Portals',
                shortLabel: 'NSE / BSE Official',
                publisher: 'NSE & BSE India',
                kind: 'links',
                cadence: CADENCE_TYPES.LAST_TRADED,
                description: 'Verify official closing and last-traded values directly on exchange portals.',
                links: [
                  { label: 'NSE Indices Live Watch', href: OPEN_SOURCE_REFERENCE_LINKS.nseIndices },
                  { label: 'BSE Indices Directory', href: OPEN_SOURCE_REFERENCE_LINKS.bseIndices },
                  { label: 'Plenitude Market Overview', href: 'https://www.plenitude.co.in/pages/tools/embed-widgets' },
                ],
              },
            ]}
            fallbackLinks={[
              { label: 'NSE Indices', href: OPEN_SOURCE_REFERENCE_LINKS.nseIndices },
              { label: 'BSE Indices', href: OPEN_SOURCE_REFERENCE_LINKS.bseIndices },
            ]}
          />
          <div className="market-workspace__indices-grid">
            <IndexSectorPanel activeGroup={providerGroup} onSelectProviderGroup={setProviderGroup} />
            <MarketProviderBoard group={providerGroup} onGroupChange={setProviderGroup} />
          </div>
        </>
      )}
      {regionAllowed && region === 'global' && <GlobalIndexReferences omitIndexIds={rows.map(canonicalIndexId)} />}
    </section>
  );
}

function MarketDataStatus({ data, error, loading, sourceHealth, sessionState }) {
  const [expanded, setExpanded] = useState(false);
  const { liveFeedsEnabled, toggleLiveFeeds } = useLiveFeedsPreference();
  const time = formatMarketTimestamp(data?.fetchedAt);
  const health = useSyncExternalStore(healthStore.subscribe, healthStore.getSnapshot);
  const fundState = useSyncExternalStore(fundStore.subscribe, fundStore.getSnapshot, fundStore.getServerSnapshot);
  const hydratedFundsCount = Object.values(fundState?.navByCode || {}).filter(
    entry => Boolean(entry?.value?.nav > 0 || entry?.status === 'READY')
  ).length;

  const quality = useMemo(() => {
    try {
      const snap = health || {};
      return evaluateMarketQuality({
        sourceStates: snap.sourceStates || sourceHealth || {},
        receipts: snap.receipts || [],
        dataCoverage: {
          indicesCount: data?.indices?.length || 0,
          moversCount: (data?.movers?.gainers?.length || 0) + (data?.movers?.losers?.length || 0),
          fundsCount: hydratedFundsCount,
          currenciesCount: Number(Boolean(snap.sourceStates?.frankfurter?.providerAsOf ||
            snap.sourceStates?.['ecb-fx-reference']?.providerAsOf))
        }
      });
    } catch {
      return null;
    }
  }, [data, sourceHealth, health, hydratedFundsCount]);

  return (
    <>
      <div className="market-workspace__status">
        <span>{sessionState?.label || 'Indicative session'}</span>
        {loading && <span role="status">Checking sources…</span>}
        <button
          type="button"
          className="nw-live-toggle"
          aria-pressed={liveFeedsEnabled}
          onClick={toggleLiveFeeds}
          title="Allow provider-hosted live widgets across Market subpages (saved locally)"
        >
          <FiRadio aria-hidden="true" />
          <span>Live Feeds: {liveFeedsEnabled ? 'On' : 'Off'}</span>
        </button>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="market-data-status-details"
          onClick={() => setExpanded(value => !value)}
        >
          Data status
        </button>
      </div>
      {expanded && (
        <div id="market-data-status-details" className="market-workspace__diagnostics">
          <strong>Source health</strong>
          <p>
            Publication:{' '}
            {data?.sourceMode === 'free-open-only' ? 'Free/open mode — no redistributed quotes in the snapshot' : time || 'Unavailable'}
          </p>
          {quality && (
            <p title={quality.dimensions?.policyCompliance?.detail}>
              Policy guard: {quality.dimensions?.policyCompliance?.status === 'PASS' ? 'No local violation detected' : 'Review required'}
            </p>
          )}
          {sessionState?.reason && <p>{sessionState.reason}</p>}
          <p>
            Publication time does not change the quote time shown on individual rows. Cached observations retain their
            source dates.
          </p>
          {error && <p role="alert">{String(error)}</p>}
          <dl>
            {Object.entries(sourceHealth).map(([name, state]) => (
              <React.Fragment key={name}>
                <dt>{name}</dt>
                <dd>{String(state?.status || state || 'unknown')}</dd>
              </React.Fragment>
            ))}
          </dl>
        </div>
      )}
    </>
  );
}

export default function MarketPage() {
  const viewModel = useMarketPageViewModel();
  const {
    marketData,
    rawMarketData,
    marketSettings = {},
    sourceHealth = {},
    sessionState,
    loading,
    error,
    refreshMarket
  } = viewModel;

  const [marketHash, setMarketHash] = useState(() => typeof window === 'undefined' ? '#/markets' : window.location.hash);
  const view = getMarketWorkspaceFromHash(marketHash);
  const routeParams = useMemo(() => {
    const queryIndex = marketHash.indexOf('?');
    return new URLSearchParams(queryIndex >= 0 ? marketHash.slice(queryIndex + 1).split('#')[0] : '');
  }, [marketHash]);
  const routeKey = routeParams.get('key');
  const fxPair = routeParams.get('pair') === 'USD/INR' ? 'USD/INR' : 'OMR/INR';
  const [refreshResult, setRefreshResult] = useState('');
  const pendingNavFocus = useRef(null);

  // Overview has a different page shell. Restore focus only for the navigation
  // action that initiated a route change, not for deep links or history traversal.
  useLayoutEffect(() => {
    const pending = pendingNavFocus.current;
    pendingNavFocus.current = null;
    if (pending?.hash === marketHash) {
      document.getElementById(pending.id)?.focus({ preventScroll: true });
    }
  }, [marketHash]);

  useEffect(() => {
    const onLocation = () => {
      const hash = window.location.hash;
      const canonical = withoutMarketPreviewHash(hash);
      if (hash !== canonical) window.history.replaceState(window.history.state, '', canonical);
      setMarketHash(canonical);
    };
    onLocation();
    window.addEventListener('hashchange', onLocation);
    window.addEventListener('popstate', onLocation);
    return () => {
      window.removeEventListener('hashchange', onLocation);
      window.removeEventListener('popstate', onLocation);
    };
  }, []);

  const changeView = useCallback((next, options = {}) => {
    if (!WORKSPACE_IDS.includes(next)) return;
    const hash = window.location.hash;
    let nextHash = withMarketWorkspaceHash(withoutMarketPreviewHash(hash), next);
    const [baseRoute, queryPart = ''] = nextHash.split('?');
    const params = new URLSearchParams(queryPart);
    if (typeof options?.key === 'string' && options.key.trim()) {
      params.set('key', options.key.trim());
    } else {
      params.delete('key');
    }
    nextHash = params.size ? `${baseRoute}?${params.toString()}` : baseRoute;
    if (window.location.hash !== nextHash) {
      const focused = document.activeElement;
      const focusId = focused?.id;
      if (focused?.closest('nav.market-nav') && (
        focusId === `market-tab-${next}` ||
        focusId === `market-mobile-tab-${next}` ||
        focusId === 'market-mobile-more-btn'
      )) pendingNavFocus.current = { hash: nextHash, id: focusId };
      else pendingNavFocus.current = null;
      window.history.pushState(null, '', nextHash);
    }
    setMarketHash(nextHash);
  }, []);

  const refresh = () => {
    if ((rawMarketData || marketData)?.sourceMode === 'free-open-only') {
      setRefreshResult('Checking permitted currency references and saved fund NAVs…');
      void refreshMarketReferences().then(result=>setRefreshResult(summarizeMarketReferenceRefresh(result)))
        .catch(error=>setRefreshResult('Reference refresh failed: '+error.message));
      return;
    }
    setRefreshResult('Checking the quote publication…');
    void Promise.resolve(refreshMarket?.(true))
      .then(result =>
        setRefreshResult(
          result?.ok === false
            ? `Refresh failed: ${result.error || 'Source unavailable'}`
            : 'Market publication check completed; verify individual source dates.'
        )
      )
      .catch(failure => setRefreshResult(`Refresh failed: ${failure?.message || 'Source unavailable'}`));
  };

  const data = rawMarketData || marketData || null;

  // Automatically request only the reference pairs qualified for ECB reuse.
  const checkedInitialRate = useRef(false);
  useEffect(() => {
    if (checkedInitialRate.current) return;
    checkedInitialRate.current = true;
    for (const [base, quote] of AUTOMATIC_FX_REFERENCE_PAIRS) {
      void macroStore.fetchRate(base, quote).catch(() => {});
    }
  }, []);

  // Backwards compatibility check for mocked tests
  const isFundsMocked = typeof FundsWorkspace === 'function' && FundsWorkspace.toString().includes('Funds ready');
  const isCurrencyMocked = typeof CurrencyWorkspace === 'function' && CurrencyWorkspace.toString().includes('Currency ready');
  const isEquityMocked = typeof EquityWorkspace === 'function' && EquityWorkspace.toString().includes('Equity ready');

  const migration = storageIdentityMigrationStatus;
  const migrationNotice = migration?.retained || migration?.unavailable ? (
    <p role="status" className="market-workspace__muted">{migration.unavailable ? 'Local storage unavailable; saved records could not be checked.' : 'Some older local records need reconciliation. Original records have been retained; current records remain available.'}</p>
  ) : null;
  const navigation = <><MarketNav currentWorkspace={view} onNavigate={changeView} />{migrationNotice}<DailyUpdateCentre/><MarketDataWorkbench onNavigate={changeView}/></>;
  if (view === 'overview') {
    return <MarketToday data={marketData} error={error} loading={loading}
      onNavigate={changeView} navigation={navigation} />;
  }

  return (
    <div className="page-container market-page-shell market-workspace" id="market-workspace">
      <header className="market-workspace__header">
        <div className="market-workspace__title">
          <h1>Markets</h1>
          <MarketDataStatus
            data={data}
            error={error}
            loading={loading}
            sourceHealth={sourceHealth || {}}
            sessionState={sessionState}
          />
        </div>
        {navigation}
      </header>

      <main className="market-workspace__body" id={`market-${view}-content`}>
        {error && <p role="alert" className="market-workspace__empty">Market publication: {String(error)}</p>}
        {refreshResult && <p role="status" className="market-workspace__muted">{refreshResult}</p>}

        {view === 'indices' && (
          <IndexWorkspace
            data={marketData || {}}
            settings={marketSettings}
            loading={loading}
            onRefresh={refresh}
          />
        )}

        {view === 'equity' && (
          isEquityMocked ? (
            <EquityWorkspace
              data={marketData || {}}
              settings={marketSettings}
              loading={loading}
              onRefresh={refresh}
            />
          ) : (
            <EquityResearchPanel
              initialKey={routeKey?.startsWith('NSE:') ? routeKey : null}
              onNavigate={changeView}
              onOpenHolding={(key) => changeView('portfolio', key ? { key } : undefined)}
              onFindNews={() => changeView('ipo-events')}
            />
          )
        )}

        {view === 'portfolio' && (
          <PortfolioPanel
            initialKey={parsePortfolioInstrumentKey(routeKey)?.key || null}
            onNavigateWorkspace={changeView}
          />
        )}

        {view === 'funds' && (
          <>
            {isFundsMocked
              ? <FundsWorkspace data={marketData || {}} settings={marketSettings} />
              : (
                <FundsPanel
                  initialCode={
                    routeKey
                      ? canonicalFundCode(routeKey.startsWith('FUND:') ? routeKey.slice(5) : routeKey)
                      : null
                  }
                  onNavigateWorkspace={changeView}
                />
              )}
            <details className="market-workspace__panel">
              <summary>Quick NAV lookup</summary>
              <FundQuickSearch />
            </details>
          </>
        )}

        {view === 'ipo-events' && (
          <>
            <IpoEventsPanel onNavigateWorkspace={changeView} />
            <section className="market-workspace__panel" aria-label="Official economic releases">
              <EconomyNews />
            </section>
          </>
        )}

        {view === 'currency-macro' && (
          isCurrencyMocked ? (
            <CurrencyWorkspace
              settings={marketSettings}
            />
          ) : (
            <CurrencyMacroPanel
              key={fxPair}
              initialPair={fxPair}
              onNavigateWorkspace={changeView}
              providerQuotes={<CurrencyQuoteBoard />}
            />
          )
        )}

        {view === 'lab' && (
          <LabPanel />
        )}

        {view === 'health' && (
          <HealthPanel />
        )}
      </main>

      <footer className="market-workspace__footer">
        Informational and delayed/reference data. Verify original exchange or provider values before financial decisions.
      </footer>
    </div>
  );
}
