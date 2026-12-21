/**
 * Market R3C — compact, action-first landing page.
 *
 * Arranges benchmark sources, saved instruments, and market tools.
 * Exchange widgets retain their own venue and attribution while native
 * observations carry their provider dates.
 */
import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { FiClock, FiExternalLink } from 'react-icons/fi';
import { canonicalIndexId, getQualifiedMarketIndexRows } from '../indices/marketIndexSelection.js';
import { deriveQualifiedTrackedMovers, qualifyTrackedEquities } from '../../../services/marketEquityPolicy.js';
import { TRACKED_NSE_METADATA, getNseQuoteUrl } from '../equity/equityMetadata.js';
import { formatMarketTimestamp, isMarketSeedRow } from '../../../utils/marketSession.js';
import { MarketNav } from './MarketNav.jsx';
import { MarketSessionHeader } from './MarketSessionHeader.jsx';
import { OverviewSlotErrorBoundary } from './OverviewSlotErrorBoundary.jsx';
import { useWatchlist, WatchlistSummary } from '../equity/index.js';
import { usePortfolioStore } from '../portfolio/portfolioStore.js';
import { describePortfolioValuation } from '../portfolio/portfolioValuation.js';
import { useVerifiedPortfolioMarks } from '../portfolio/useVerifiedPortfolioMarks.js';
import { isDemoSamplePortfolio } from '../portfolio/demoSamplePortfolio.js';
import { useFundStore } from '../funds/fundStore.js';
import { useMacroStore } from '../macro/macroStore.js';
import { evaluateFxObservation, canConvertFxRate } from '../macro/fxFreshness.js';
import { healthStore } from '../health/healthStore.js';
import { OPEN_SOURCE_REFERENCE_LINKS } from '../../../services/marketFreeOpenPolicy.js';
import { R21_MARKET_WORKSPACE_IDS } from '../../contracts/index.js';
import { HEADLINE_INDICES, selectHeadlineIndexBoard } from '../indices/headlineIndexResolution.js';
import { BseIndexCloses, BseSectorStockCloses, BseStockCloses, CurrencyAndGoldQuotes } from './MarketOverviewQuotes.jsx';
import './MarketDeskOverview.css';

const DEFAULT_SLOTS = Object.freeze({
  providerBoard: null, watchlist: null, portfolio: null,
  fundSearch: null, currency: null, events: null,
  marketBriefing: null, sourceHealth: null, investmentLab: null
});

function QualifiedSlot({ title, workspace, onNavigate, children, fallback }) {
  return (
    <OverviewSlotErrorBoundary
      slotTitle={title}
      workspaceId={workspace}
      workspaceTitle={title}
      onNavigate={onNavigate}
    >
      {children || fallback}
    </OverviewSlotErrorBoundary>
  );
}

function Metric({ label, value, detail, destination, onNavigate }) {
  return (
    <button type="button" className="md3-metric" onClick={() => onNavigate(destination)}>
      <span className="md3-metric-label">{label}</span>
      <strong className="md3-metric-value">{value}</strong>
      <span className="md3-metric-detail">{detail}</span>
    </button>
  );
}

function jumpToSection(id) {
  const heading = document.getElementById(id);
  if (!heading) return;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView?.({ block: 'start' });
}

function DeskCard({ id, title, action, destination, onNavigate, wide = false, children, layoutId }) {
  return (
    <section className={'md3-card' + (wide ? ' md3-card--wide' : '')} aria-labelledby={id} data-layout={layoutId}>
      <div className="md3-card-head">
        <h2 id={id} tabIndex={-1}>{title}</h2>
        {destination && (
          <button type="button" className="md3-card-action" onClick={() => onNavigate(destination)}>
            {action || 'Open workspace'}
          </button>
        )}
      </div>
      <div className="md3-card-content">{children}</div>
    </section>
  );
}

const DISPLAY_QUOTE_MODES = new Set(['live', 'snapshot', 'cache', 'stale-snapshot', 'stale-cache']);

function getDatedIndexObservations(data) {
  if (!DISPLAY_QUOTE_MODES.has(data?.sourceMode)) return [];
  return getQualifiedMarketIndexRows(data)
    .filter(({ row }) => row.quoteAt != null && (row.sourceProvider || row.source) && !isMarketSeedRow(row))
    .sort((a, b) => b.time - a.time);
}

function MarketPulse({ data, indices }) {
  const observations = getDatedIndexObservations(data);
  const isLastAvailable = data?.sourceMode !== 'live';
  const sourceStates = new Map(selectHeadlineIndexBoard().map(row => [row.instrumentId,row]));

  return (
    <div className={indices.length === 2 ? 'md3-pulse-list md3-pulse-list--nse' : 'md3-pulse-list'}>
      {indices.map(index => {
        const indexId = index.instrumentId.replace(/^INDEX:/, 'index:');
        const sourceState = sourceStates.get(index.instrumentId);
        const observation = observations.find(({ id }) => id === indexId);

        return (
          <a key={index.instrumentId} className="md3-pulse-row" href={index.referenceUrl}
            target="_blank" rel="noopener noreferrer">
            <span className="md3-pulse-identity">
              <strong>{index.displayName === 'NIFTY BANK' ? 'NIFTY Bank' : index.displayName}</strong>
              <small className="md3-pulse-caption">
                {index.exchange} <FiExternalLink aria-hidden="true" />
              </small>
            </span>
            <span className="md3-pulse-observation">
              {observation ? (
                <>
                  <strong>{observation.value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>
                  {isLastAvailable && (
                    <small className="md3-pulse-caption md3-pulse-history">
                      <FiClock aria-hidden="true" /> Last available
                    </small>
                  )}
                  <small>
                    {observation.row.sourceProvider || observation.row.source} ·{' '}
                    <time dateTime={new Date(observation.time).toISOString()}>
                      {formatMarketTimestamp(observation.time)}
                    </time>
                  </small>
                </>
              ) : <small>{data?.sourceMode === 'free-open-only' && sourceState ? (sourceState.hostedAttemptAllowed ? 'Provider display on request' : 'Official NSE quotes') : 'No saved value'}</small>}
            </span>
          </a>
        );
      })}
    </div>
  );
}

const CANONICAL_SECTORS = Object.freeze([
  {
    id: 'banking',
    name: 'Banking & Financials',
    benchmark: 'NIFTY Bank',
    symbol: '^NSEBANK',
    url: 'https://www.niftyindices.com/indices/equity/sectoral-indices/nifty-bank',
    classification: /Banking|Financial Services/i,
  },
  {
    id: 'it',
    name: 'Information Technology',
    benchmark: 'NIFTY IT',
    symbol: '^CNXIT',
    url: 'https://www.niftyindices.com/indices/equity/sectoral-indices/nifty-it',
    classification: /Information Technology/i,
  },
  {
    id: 'auto',
    name: 'Automobiles',
    benchmark: 'NIFTY Auto',
    symbol: '^CNXAUTO',
    url: 'https://www.niftyindices.com/indices/equity/sectoral-indices/nifty-auto',
    classification: /Automobile/i,
  },
  {
    id: 'pharma',
    name: 'Pharma & Healthcare',
    benchmark: 'NIFTY Pharma',
    symbol: '^CNXPHARMA',
    url: 'https://www.niftyindices.com/indices/equity/sectoral-indices/nifty-pharma',
    classification: /Pharma|Healthcare/i,
  },
  {
    id: 'fmcg',
    name: 'Consumer Goods (FMCG)',
    benchmark: 'NIFTY FMCG',
    symbol: '^CNXFMCG',
    url: 'https://www.niftyindices.com/indices/equity/sectoral-indices/nifty-fmcg',
    classification: /Consumer Goods/i,
  },
  {
    id: 'energy',
    name: 'Energy',
    benchmark: 'NIFTY Energy',
    symbol: '^CNXENERGY',
    url: 'https://www.niftyindices.com/indices/equity/thematic-indices/nifty-energy',
    classification: /Energy|Petrochemicals/i,
  },
]);

function SectorQuote({ value, time, source, isLastAvailable, currency = '' }) {
  return (
    <div className="md3-sector-value">
      <strong>{currency}{value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>
      {isLastAvailable && <small className="md3-pulse-caption"><FiClock aria-hidden="true" /> Last available</small>}
      <small>{source} · <time dateTime={new Date(time).toISOString()}>{formatMarketTimestamp(time)}</time></small>
    </div>
  );
}

function NSEMovers({ data }) {
  const { sessionDate, universeSize, quotedCount, rankedCount, gainers, losers } = deriveQualifiedTrackedMovers(
    DISPLAY_QUOTE_MODES.has(data?.sourceMode) ? data.equities : []
  );
  return (
    <div className="md3-sector-value">
      <strong>Tracked NSE movers</strong>
      <small>{quotedCount}/{universeSize} quoted · {rankedCount}/{universeSize} with a prior close</small>
      {sessionDate && <small>Session <time dateTime={sessionDate}>{sessionDate}</time></small>}
      {rankedCount === 0 && <small>Rankings unavailable. Open NSE gainers and losers for official results.</small>}
      {[['Gainers', gainers], ['Losers', losers]].map(([label, rows]) => rows.length > 0 && (
        <div key={label}>
          <strong>{label}</strong>
          <ul>
            {rows.map(row => (
              <li key={row.id}>
                <a href={getNseQuoteUrl(row.symbol)} target="_blank" rel="noopener noreferrer">{row.symbol}</a>{' '}
                {row.changePercent.toFixed(2)}%
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Uses the active industry's tracked companies for both the NSE links and the BSE closing board. */
function SectorBreakdown({ data, onNavigate, showBseCloses }) {
  const [activeSector, setActiveSector] = useState(CANONICAL_SECTORS[0]);
  const canDisplayQuotes = DISPLAY_QUOTE_MODES.has(data?.sourceMode);
  const isLastAvailable = data?.sourceMode !== 'live';
  const sectorId = canonicalIndexId({ ...activeSector, exchange: 'NSE' });
  const benchmark = getDatedIndexObservations(data).find(({ id }) => id === sectorId);
  const equities = canDisplayQuotes ? qualifyTrackedEquities(data.equities) : [];
  const equityBySymbol = new Map(equities.map(quote => [quote.symbol, quote]));
  const stocks = Object.values(TRACKED_NSE_METADATA)
    .filter(({ sector }) => activeSector.classification.test(sector));

  return (
    <div className="md3-sector-explorer">
      <div className="md3-sector-tabs" role="group" aria-label="Select market sector">
        {CANONICAL_SECTORS.map(sector => (
          <button
            key={sector.id}
            type="button"
            aria-pressed={activeSector === sector}
            className={'md3-sector-tab' + (activeSector === sector ? ' is-active' : '')}
            onClick={() => setActiveSector(sector)}
          >
            {sector.name}
          </button>
        ))}
      </div>

      <div className="md3-sector-panel">
        <div className="md3-sector-summary">
          <div>
            <div className="md3-sector-benchmark-line">
              <span className="md3-sector-title">Benchmark</span>
              <a href={activeSector.url} target="_blank" rel="noopener noreferrer" className="md3-sector-benchmark-badge">
                {activeSector.benchmark} <FiExternalLink aria-hidden="true" />
              </a>
            </div>
            {benchmark && (
              <SectorQuote value={benchmark.value} time={benchmark.time}
                source={benchmark.row.sourceProvider || benchmark.row.source}
                isLastAvailable={isLastAvailable} />
            )}
          </div>
          <button type="button" className="md3-secondary md3-sector-fund-btn" onClick={() => onNavigate?.('funds')}>
            Find mutual funds →
          </button>
        </div>

        <div>
          <div className="md3-compact-caption">Tracked stocks by industry · {stocks.length}</div>
          <div className="md3-sector-stock-grid">
            {stocks.map(({ symbol, name, exchange }) => {
              const quote = equityBySymbol.get(symbol);
              return (
                <div key={symbol} className="md3-stock-card">
                  <div className="md3-stock-card-top">
                    <a href={getNseQuoteUrl(symbol)} target="_blank" rel="noopener noreferrer" className="md3-stock-symbol">
                      {symbol} <FiExternalLink aria-hidden="true" />
                    </a>
                    <span className="md3-stock-exchange">{exchange}</span>
                  </div>
                  <span className="md3-stock-name">{name}</span>
                  {quote && (
                    <SectorQuote value={quote.value} time={Date.parse(quote.quoteAt)}
                      source={quote.sourceProvider || quote.provider || quote.source}
                      isLastAvailable={isLastAvailable} currency="₹" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {showBseCloses && <BseSectorStockCloses key={activeSector.id} stocks={stocks} />}
      </div>
    </div>
  );
}

export function MarketDeskOverview({
  onNavigate, data = {}, settings = {}, slots: customSlots = {},
  onRefresh = null, refreshing = false, currentWorkspace = 'overview', hideNav = false, showSessionHeader = true
}) {
  const slots = { ...DEFAULT_SLOTS, ...customSlots };
  const showProviderQuotes = data?.sourceMode === 'free-open-only' && Boolean(slots.providerBoard);
  const pulseIndices = showProviderQuotes ? HEADLINE_INDICES.filter(index => index.exchange === 'NSE') : HEADLINE_INDICES;
  const health = useSyncExternalStore(healthStore.subscribe, healthStore.getSnapshot);
  const { keys: savedSymbols } = useWatchlist();
  const { state: portfolioState } = usePortfolioStore();
  const { state: fundState } = useFundStore();
  const { state: macroState } = useMacroStore();
  const [healthExpanded, setHealthExpanded] = useState(false);
  const marketNav = id => {
    if (R21_MARKET_WORKSPACE_IDS.includes(id) && typeof onNavigate === 'function') onNavigate(id);
  };

  const portfolios = portfolioState?.portfolios || [];
  const active = portfolios.find((p) => p.id === portfolioState?.activePortfolioId) || portfolios[0];
  const marks = useVerifiedPortfolioMarks(active);
  const portfolio = useMemo(() => ({ ...describePortfolioValuation(active?.transactions || [], marks), demo: isDemoSamplePortfolio(active) }), [active, marks]);
  const fx = macroState.ratesByPair['OMR/INR']?.value || null;
  const fxState = evaluateFxObservation(fx?.date);
  const validRate = canConvertFxRate(fx);
  const recentReceipts = health.receiptsSummary?.totalRetained || 0;
  const datedSources = Object.values(health.sourceStates || {})
    .filter(item => item.providerAsOf);
  const holdingsStatus = portfolio.demo ? 'Sample holdings (not personal)'
    : portfolio.status === 'HISTORICAL' ? `Historical manual marks · ${portfolio.date}`
    : portfolio.status === 'EMPTY' ? 'Local trade ledger' : portfolio.note;

  return (
    <div className="market-desk-r3c" data-testid="market-desk-r3c">
      {showSessionHeader && (
        <MarketSessionHeader
          sessionState={data?.sessionState}
          sourceMode={data?.sourceMode || 'free-open-only'}
          onNavigate={marketNav}
          onRefresh={data?.sourceMode === 'free-open-only' ? null : onRefresh}
          refreshing={refreshing}
          tradingHolidays={settings?.tradingHolidays}
        />
      )}
      {!hideNav && <MarketNav currentWorkspace={currentWorkspace} onNavigate={marketNav} />}

      <div className="md3-body">
        <details className="md3-section-shortcuts"><summary>Section shortcuts</summary><div className="md3-jump-links" role="group" aria-label="Jump to a Market section">
          <button type="button" onClick={() => jumpToSection('md3-pulse')}>Indices</button>
          <button type="button" onClick={() => jumpToSection('md3-watchlist')}>Watchlist</button>
          <button type="button" onClick={() => jumpToSection('md3-currency')}>Rates</button>
          <button type="button" onClick={() => jumpToSection('md3-funds')}>Find fund</button>
          <button type="button" onClick={() => jumpToSection('md3-briefing')}>News</button>
          <button type="button" onClick={() => jumpToSection('md3-sectors')}>Sectors</button>
        </div></details>

        <div className="md3-grid">
          <DeskCard id="md3-pulse" layoutId="md3-pulse" title="India Market Pulse"
            action="All indices" destination="indices" onNavigate={marketNav}>
            <div className="md3-benchmarks">
              <MarketPulse data={data} indices={pulseIndices} />
              {showProviderQuotes && <BseIndexCloses />}
              {slots.providerBoard && (
                <button type="button" className="md3-secondary md3-bse-jump"
                  onClick={() => jumpToSection('md3-provider')}>More BSE closing prices</button>
              )}
            </div>
          </DeskCard>

          <DeskCard id="md3-watchlist" layoutId="md3-watchlist" title="My Watchlist" action="Manage Watchlist"
            destination="equity" onNavigate={marketNav}>
            <QualifiedSlot title="My Watchlist" workspace="equity" onNavigate={marketNav}
              fallback={<WatchlistSummary compact onNavigate={marketNav} />}>
              {slots.watchlist}
            </QualifiedSlot>
            {showProviderQuotes && <BseStockCloses savedKeys={savedSymbols} />}
          </DeskCard>

          <DeskCard id="md3-currency" layoutId="md3-currency" title={showProviderQuotes ? 'Currency & Gold' : 'Currency Rates'}
            action="All rates" destination="currency-macro" onNavigate={marketNav}>
            <QualifiedSlot title="Currency Tool" workspace="currency-macro" onNavigate={marketNav}
              fallback={<button type="button" className="md3-primary" onClick={() => marketNav('currency-macro')}>
                Check dated reference rate
              </button>}>
              {slots.currency}
            </QualifiedSlot>
            {showProviderQuotes && <CurrencyAndGoldQuotes />}
          </DeskCard>

          <DeskCard id="md3-portfolio" layoutId="md3-portfolio" title="Portfolio & Investment Lab"
            action="Open Portfolio" destination="portfolio" onNavigate={marketNav}>
            <QualifiedSlot title="Portfolio" workspace="portfolio" onNavigate={marketNav}
              fallback={<p className="md3-muted">Local holdings · Moving-average P&amp;L · Manual marks</p>}>
              {slots.portfolio}
            </QualifiedSlot>
            <div className="md3-card-bottom">
              <button type="button" className="md3-secondary" onClick={() => marketNav('lab')}>
                Launch Calculators
              </button>
            </div>
          </DeskCard>

          <DeskCard id="md3-funds" layoutId="md3-funds" title="Mutual Fund Quick Search"
            action="Research funds" destination="funds" onNavigate={marketNav}>
            <div className="md3-compact-caption">Saved: {fundState.savedCodes?.length || 0}/12 · Direct scheme lookup</div>
            <QualifiedSlot title="Mutual Funds" workspace="funds" onNavigate={marketNav}
              fallback={<button type="button" className="md3-primary" onClick={() => marketNav('funds')}>
                Find a fund by name or scheme code
              </button>}>
              {slots.fundSearch}
            </QualifiedSlot>
          </DeskCard>

          <DeskCard id="md3-sectors" layoutId="md3-sectors" title="Movers & Sector References" wide
            action="Explore sectors" destination="indices" onNavigate={marketNav}>
            <SectorBreakdown data={data} onNavigate={marketNav} showBseCloses={showProviderQuotes} />
            <div className="md3-link-grid">
              <a href={OPEN_SOURCE_REFERENCE_LINKS.nseMovers} target="_blank" rel="noopener noreferrer">NSE gainers and losers</a>
              <a href={OPEN_SOURCE_REFERENCE_LINKS.nseIndices} target="_blank" rel="noopener noreferrer">NSE sector indices</a>
              <a href={OPEN_SOURCE_REFERENCE_LINKS.bseIndices} target="_blank" rel="noopener noreferrer">BSE index boards</a>
              <button type="button" onClick={() => marketNav('indices')}>Compare index references</button>
            </div>
            <NSEMovers data={data} />
          </DeskCard>

          <DeskCard id="md3-provider" layoutId="md3-provider" title="BSE Provider Board"
            action="Provider choices" destination="indices" onNavigate={marketNav}>
            <QualifiedSlot title="Provider Board" workspace="indices" onNavigate={marketNav}
              fallback={<a className="md3-provider-link" href="https://www.tradingview.com/markets/stocks-india/"
                target="_blank" rel="noopener noreferrer">
                Open TradingView India market boards
              </a>}>
              {slots.providerBoard}
            </QualifiedSlot>
          </DeskCard>

          <DeskCard id="md3-briefing" layoutId="md3-briefing" title="Market Briefing"
            action="All Events & News" destination="ipo-events" onNavigate={marketNav}>
            <QualifiedSlot title="Events" workspace="ipo-events" onNavigate={marketNav}
              fallback={<button type="button" className="md3-primary" onClick={() => marketNav('ipo-events')}>
                View dated events
              </button>}>
              {slots.marketBriefing}
            </QualifiedSlot>
          </DeskCard>

          <DeskCard id="md3-events" layoutId="md3-events" title="IPO / NFO / Verified Events" wide
            action="Open IPO & Events Workspace" destination="ipo-events" onNavigate={marketNav}>
            <div className="md3-event-actions">
              <a href={OPEN_SOURCE_REFERENCE_LINKS.nseIpo || 'https://www.nseindia.com/market-data/all-upcoming-issues-ipo'}
                target="_blank" rel="noopener noreferrer">NSE official IPO</a>
              <a href="https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx"
                target="_blank" rel="noopener noreferrer">BSE official IPO</a>
              <button type="button" onClick={() => marketNav('ipo-events')}>Upcoming events calendar</button>
            </div>
            {slots.events && (
              <QualifiedSlot title="Market Events" workspace="ipo-events" onNavigate={marketNav}>
                {slots.events}
              </QualifiedSlot>
            )}
          </DeskCard>
        </div>

        <div className="md3-metrics" aria-label="Your market desk metrics">
          <Metric label="Watchlist" value={String(savedSymbols.length) + ' / 12'}
            detail="Saved equities" destination="equity" onNavigate={marketNav} />
          <Metric label="Portfolio" value={String(portfolio?.activeHoldingsCount || 0)}
            detail={holdingsStatus} destination="portfolio" onNavigate={marketNav} />
          <Metric label="Funds" value={String(fundState.savedCodes?.length || 0)}
            detail="Saved schemes" destination="funds" onNavigate={marketNav} />
          <Metric label="OMR / INR" value={validRate ? fx.rate.toFixed(2) : fxState?.freshness === 'EXPIRED' ? 'Expired' : 'Check rate'}
            detail={fx?.date ? 'Provider date: ' + fx.date : 'On-demand reference'} destination="currency-macro" onNavigate={marketNav} />
          <Metric label="Source evidence" value={String(recentReceipts)}
            detail="Local request receipts" destination="health" onNavigate={marketNav} />
        </div>

        <section className="md3-health" aria-labelledby="md3-health-title">
          <div className="md3-health-main">
            <div>
              <h2 id="md3-health-title">Data Provenance & Source Health</h2>
              <div className="md3-health-meta">
                {recentReceipts} recorded checks · {datedSources.length} dated sources ·
                Freshness: {health.qualityEvaluation?.dimensions?.freshness?.status || 'NOT_CHECKED'}
              </div>
            </div>
            <div className="md3-health-actions">
              <button type="button" className="md3-secondary" aria-label="Inspect Health"
                aria-expanded={healthExpanded} onClick={() => setHealthExpanded(value => !value)}>
                {healthExpanded ? 'Hide source details' : 'Inspect Health'}
              </button>
              <button type="button" className="md3-primary" onClick={() => marketNav('health')}>
                Full Health Workspace
              </button>
            </div>
          </div>
          {healthExpanded && (
            <div className="md3-health-expanded">
              <p>MARKET_FREE_OPEN_ONLY = true · Provider dates are not request dates.</p>
              <p>PROVIDER_EMBED · Free branded widget · Isolated iframe</p>
              <QualifiedSlot title="Source Rights" workspace="health" onNavigate={marketNav}
                fallback={<div className="md3-muted">No source activity available on this device.</div>}>
                {slots.sourceHealth}
              </QualifiedSlot>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default MarketDeskOverview;
