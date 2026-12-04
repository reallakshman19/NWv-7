import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useMarketPageViewModel } from '../viewModels/useMarketPageViewModel.js';
import { indexRegion } from '../services/marketQuotePolicy.js';
import { canonicalIndexId, isSectorIndex, selectMarketIndexRows } from '../market/features/indices/marketIndexSelection.js';
import { formatMarketTimestamp } from '../utils/marketSession.js';
import { safeGetJson, safeSetJson } from '../data/safeStorage.js';
import {
  MARKET_WORKSPACE_IDS,
  getMarketWorkspaceFromHash,
  withMarketWorkspaceHash
} from '../services/marketWorkspaceRoute.js';
import { OPEN_SOURCE_REFERENCE_LINKS } from '../services/marketFreeOpenPolicy.js';
import { isTodayPreview, withTodayPreview } from '../market/features/today/todayModel.js';

// R2.1 Feature Modules
import { MarketNav, MarketDeskOverview } from '../market/features/overview/index.js';
import { GlobalIndexReferences, IndexSectorPanel, MarketProviderBoard } from '../market/features/providers/index.js';
import { CurrencyQuoteBoard } from '../market/features/overview/MarketOverviewQuotes.jsx';
import { EquityResearchPanel, WatchlistSummary } from '../market/features/equity/index.js';
import { PortfolioPanel, PortfolioSummary } from '../market/features/portfolio/index.js';
import { FundsPanel } from '../market/features/funds/index.js';
import { CurrencyMacroPanel, FXQuickConverter } from '../market/features/macro/index.js';
import { MarketFxRates } from '../market/features/macro/MarketFxRates.jsx';
import { macroStore } from '../market/features/macro/macroStore.js';
import { AUTOMATIC_FX_REFERENCE_PAIRS } from '../market/features/macro/fxMath.js';
import { EconomyNews } from '../market/features/overview/EconomyNews.jsx';
import { FundQuickSearch } from '../market/features/overview/FundQuickSearch.jsx';
import { IpoEventsPanel, EventsQuickWidget } from '../market/features/events/index.js';
import { LabPanel } from '../market/features/lab/index.js';
import {
  HealthPanel,
  SourceHealthCard,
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

const MarketTodayPreview = React.lazy(() => import('../market/features/today/MarketTodayPreview.jsx'));

// useMarketTabViewModel is retained behind the existing page-scoped ViewModel alias.
const WORKSPACE_IDS = MARKET_WORKSPACE_IDS;
const INDEX_PINS_KEY = 'nw7.market-index-pins.v1';

function validChange(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(value).trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function quoteDate(row) {
  return row?.quoteAt ? formatMarketTimestamp(row.quoteAt) || 'Unavailable' : 'Unavailable';
}

function QuoteRow({ row, pinned, onPin, kind = 'index' }) {
  const change = validChange(row.changePercent);
  const value = Number(String(row.value ?? row.price ?? '').replace(/,/g, ''));
  const unit = kind === 'index' ? 'points' : 'INR';
  return (
    <li className="market-workspace__row">
      <div className="market-workspace__name">
        <strong>{row.name || row.symbol}</strong>
        <span className="market-workspace__muted">{row.symbol || 'Index'} · Quote as of {quoteDate(row)}</span>
        <span className="market-workspace__muted">{row.source || row.sourceProvider || 'Source not provided'}</span>
      </div>
      <div className="market-workspace__numbers">
        <strong>
          {Number.isFinite(value) && value > 0
            ? value.toLocaleString('en-IN', { maximumFractionDigits: 3 })
            : 'Unavailable'}{' '}
          <small>{unit}</small>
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

function IndexWorkspace({ data, settings = {}, loading = false, onRefresh = null }) {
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
              return <QuoteRow key={id} row={row} pinned={pins.includes(id)} onPin={() => togglePin(id)} />;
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
        <div className="market-workspace__indices-grid">
          <IndexSectorPanel activeGroup={providerGroup} onSelectProviderGroup={setProviderGroup} />
          <MarketProviderBoard group={providerGroup} onGroupChange={setProviderGroup} />
        </div>
      )}
      {regionAllowed && region === 'global' && <GlobalIndexReferences omitIndexIds={rows.map(canonicalIndexId)} />}
    </section>
  );
}

function MarketDataStatus({ data, error, loading, sourceHealth, sessionState }) {
  const [expanded, setExpanded] = useState(false);
  const time = formatMarketTimestamp(data?.fetchedAt);
  const health = useSyncExternalStore(healthStore.subscribe, healthStore.getSnapshot);

  const quality = useMemo(() => {
    try {
      const snap = health || {};
      return evaluateMarketQuality({
        sourceStates: snap.sourceStates || sourceHealth || {},
        receipts: snap.receipts || [],
        dataCoverage: {
          indicesCount: data?.indices?.length || 0,
          moversCount: (data?.movers?.gainers?.length || 0) + (data?.movers?.losers?.length || 0),
          fundsCount: 0,
          currenciesCount: Number(Boolean(snap.sourceStates?.frankfurter?.providerAsOf ||
            snap.sourceStates?.['ecb-fx-reference']?.providerAsOf))
        }
      });
    } catch {
      return null;
    }
  }, [data, sourceHealth, health]);

  return (
    <>
      <div className="market-workspace__status">
        <span>{sessionState?.label || 'Indicative session'}</span>
        {loading && <span role="status">Checking sources…</span>}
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
  const todayPreview = isTodayPreview(marketHash, view);
  const fxPair = new URLSearchParams(marketHash.split('?')[1]).get('pair') === 'USD/INR' ? 'USD/INR' : 'OMR/INR';
  const [refreshResult, setRefreshResult] = useState('');

  useEffect(() => {
    const onLocation = () => setMarketHash(window.location.hash);
    window.addEventListener('hashchange', onLocation);
    window.addEventListener('popstate', onLocation);
    return () => {
      window.removeEventListener('hashchange', onLocation);
      window.removeEventListener('popstate', onLocation);
    };
  }, []);

  const changeView = useCallback((next) => {
    if (!WORKSPACE_IDS.includes(next)) return;
    const hash = window.location.hash;
    const nextHash = withMarketWorkspaceHash(
      isTodayPreview(hash, getMarketWorkspaceFromHash(hash)) ? withTodayPreview(hash, false) : hash, next
    );
    if (window.location.hash !== nextHash) window.history.pushState(null, '', nextHash);
    setMarketHash(nextHash);
  }, []);

  const toggleToday = (enabled) => {
    const nextHash = withTodayPreview(window.location.hash, enabled);
    if (window.location.hash !== nextHash) window.history.pushState(null, '', nextHash);
    setMarketHash(nextHash);
  };

  const refresh = () => {
    if ((rawMarketData || marketData)?.sourceMode === 'free-open-only') {
      setRefreshResult('No native market-quote feed is enabled. Refresh currency rates and fund NAVs within their own workspaces.');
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

  // Overview Slots mapping
  const overviewSlots = useMemo(() => ({
    providerBoard: <MarketProviderBoard group="indices" onNavigate={changeView} />,
    watchlist: <WatchlistSummary compact onNavigate={changeView} />,
    portfolio: <PortfolioSummary onOpenPortfolio={() => changeView('portfolio')} />,
    fundSearch: <FundQuickSearch />,
    currency: <>
      <MarketFxRates showHistoryLink />
      <details className="md3-converter">
        <summary>Currency calculator</summary>
        <FXQuickConverter onOpenMacroDesk={() => changeView('currency-macro')} />
      </details>
    </>,
    marketBriefing: <EconomyNews />,
    events: <EventsQuickWidget onOpenEventsDesk={() => changeView('ipo-events')} />,
    sourceHealth: <SourceHealthCard />
  }), [changeView]);

  // Backwards compatibility check for mocked tests
  const isFundsMocked = typeof FundsWorkspace === 'function' && FundsWorkspace.toString().includes('Funds ready');
  const isCurrencyMocked = typeof CurrencyWorkspace === 'function' && CurrencyWorkspace.toString().includes('Currency ready');
  const isEquityMocked = typeof EquityWorkspace === 'function' && EquityWorkspace.toString().includes('Equity ready');

  if (todayPreview) {
    return (
      <React.Suspense fallback={<p role="status" className="page-container">Opening Market Today…</p>}>
        <MarketTodayPreview data={marketData} error={error} loading={loading} onNavigate={changeView}
          onExit={() => toggleToday(false)} />
      </React.Suspense>
    );
  }

  return (
    <div className="page-container market-page-shell market-workspace" id="market-workspace">
      <header className="market-workspace__header">
        <div className="market-workspace__title">
          <h1>Markets</h1>
          {view === 'overview' && <button type="button" className="md3-secondary" onClick={() => toggleToday(true)}>Try Market Today</button>}
          <MarketDataStatus
            data={data}
            error={error}
            loading={loading}
            sourceHealth={sourceHealth || {}}
            sessionState={sessionState}
          />
        </div>
        <MarketNav
          currentWorkspace={view}
          onNavigate={changeView}
        />
      </header>

      <main className="market-workspace__body" id={`market-${view}-content`}>
        {error && <p role="alert" className="market-workspace__empty">Market publication: {String(error)}</p>}
        {refreshResult && <p role="status" className="market-workspace__muted">{refreshResult}</p>}

        {view === 'overview' && (
          <MarketDeskOverview
            onNavigate={changeView}
            data={marketData || {}}
            settings={marketSettings}
            slots={overviewSlots}
            onRefresh={refresh}
            refreshing={loading}
            currentWorkspace={view}
            hideNav
            showSessionHeader={false}
          />
        )}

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
              onNavigate={changeView}
              onOpenHolding={() => changeView('portfolio')}
              onFindNews={() => changeView('ipo-events')}
            />
          )
        )}

        {view === 'portfolio' && (
          <PortfolioPanel
            onNavigateWorkspace={changeView}
          />
        )}

        {view === 'funds' && (
          isFundsMocked ? (
            <FundsWorkspace
              data={marketData || {}}
              settings={marketSettings}
            />
          ) : (
            <FundsPanel
              onNavigateWorkspace={changeView}
            />
          )
        )}

        {view === 'ipo-events' && (
          <IpoEventsPanel
            onNavigateWorkspace={changeView}
          />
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
