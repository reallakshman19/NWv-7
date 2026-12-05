import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  FiActivity,
  FiAlertTriangle,
  FiArrowRight,
  FiCalendar,
  FiLayers,
  FiList,
  FiRadio,
  FiRefreshCw,
  FiTrendingUp,
  FiX,
} from 'react-icons/fi';
import { fromCanonicalKey } from '../equity/equityModel.js';
import { getEquityMetadata, getNseQuoteUrl } from '../equity/equityMetadata.js';
import { useWatchlist } from '../equity/watchlistStore.js';
import { useEventsStore } from '../events/eventsStore.js';
import { FxReferenceCredit } from '../macro/FxReferenceCredit.jsx';
import { useMacroStore } from '../macro/macroStore.js';
import { SpotMetalsPanel } from '../macro/SpotMetalsPanel.jsx';
import { useCommoditiesStore } from '../macro/commoditiesClient.js';
import { useFundStore } from '../funds/fundStore.js';
import { describeFundNav } from '../../contracts/observationDisplay.js';
import { usePortfolioStore } from '../portfolio/portfolioStore.js';
import { DEMO_INSTRUMENT_LABELS, summarizePortfolioByAssetClass } from '../portfolio/demoSamplePortfolio.js';
import { replayPortfolio } from '../portfolio/portfolioAccounting.js';
import { describePortfolioValuation } from '../portfolio/portfolioValuation.js';
import { selectTrackedQuoteDisplay } from '../../contracts/observationDisplay.js';
import { formatMarketTimestamp, getMarketSessionState } from '../../../utils/marketSession.js';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import { useAppThemeMode, useLiveFeedsPreference } from '../../services/liveFeedsPreference.js';
import { useEmbedFrameLifecycle } from '../../services/useEmbedFrameLifecycle.js';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { MultiTierDeck } from '../../components/MultiTierDeck.jsx';
import { getPlenitudeWidgetUrl, HEADLINE_INDEX_CHART_URL } from '../indices/headlineIndexResolution.js';
import { TRADINGVIEW_FRAME_SANDBOX } from '../providers/tradingViewFrame.js';
import { checkPriceSourceRequest } from '../../contracts/priceSourceQualification.js';
import { selectTodayEvents, selectTodayFx, todayHistoryPoints } from './todayModel.js';
import { MarketTrendChart } from './MarketTrendChart.jsx';
import { MarketPulse } from './MarketPulse.jsx';
import '../../components/marketBento.css';
import './marketToday.css';

const HISTORY_DAYS = 30;
const compactRate = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatRate = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const WATCHLIST_BSE_SYMBOLS = new Set([
  'RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'ITC', 'BHARTIARTL',
  'KOTAKBANK', 'LT', 'HINDUNILVR', 'AXISBANK', 'BAJFINANCE', 'MARUTI', 'WIPRO', 'SUNPHARMA',
]);

function Action({ children, ...props }) {
  return (
    <button type="button" className="mt-action" {...props}>
      {children} <FiArrowRight aria-hidden="true" />
    </button>
  );
}

function Panel({ icon: Icon, title, badge = null, action, children, className = '' }) {
  const id = useId();

  return (
    <section className={`mt-panel ${className}`.trim()} aria-labelledby={id}>
      <div className="mt-panel-head">
        <div className="nw-deck__title-row">
          <h2 id={id}>
            {React.createElement(Icon, { 'aria-hidden': true })} {title}
          </h2>
          {badge}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Detail({ title, onClose, children }) {
  const headingId = useId();
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    const opener = document.activeElement;
    node.showModal();

    return () => {
      if (node.open) node.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="mt-detail"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="mt-panel-head">
        <h2 id={headingId}>{title}</h2>
        <button type="button" className="mt-close" aria-label="Close details" onClick={onClose}>
          <FiX aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function Quote({ quote, compact = false }) {
  return (
    <>
      <strong className="mt-quote-value nw-num-mono">
        {quote.rate ? (compact ? compactRate : formatRate).format(quote.rate.rate) : '—'}
      </strong>
      <span className="mt-quote-meta">
        {quote.status}
        {quote.date && (
          <>
            {!quote.rate ? ' since ' : ' · '}
            <time dateTime={quote.date}>{quote.date}</time>
          </>
        )}
      </span>
    </>
  );
}

function FxTrend({ state, actions }) {
  const [load, setLoad] = useState('idle');
  const pending = useRef(false);
  const points = todayHistoryPoints(state.historyByPair['USD/INR']?.[HISTORY_DAYS]);
  const source = state.historySourcesByPair?.['USD/INR']?.[HISTORY_DAYS];
  const canPlot = points.length >= 2 && Boolean(source);
  const requestHistory = async () => {
    if (pending.current) return;
    pending.current = true;
    setLoad('loading');
    try {
      const series = await actions.fetchRateHistory('USD', 'INR', HISTORY_DAYS);
      setLoad(todayHistoryPoints(series).length >= 2 ? 'done' : 'insufficient');
    } catch {
      setLoad('failed');
    } finally {
      pending.current = false;
    }
  };

  return (
    <>
      {canPlot ? (
        <MarketTrendChart
          points={points.map((point) => ({ date: point.date, value: point.rate }))}
          label="USD to INR"
          seriesLabel="daily reference points"
          formatValue={(value) => formatRate.format(value)}
          tableLabel="View exact rates"
          unit="INR per USD"
        >
          {points.length} daily reference points, not intraday prices.{' '}
          <FxReferenceCredit rate={{ deliverySource: source }} history />
        </MarketTrendChart>
      ) : (
        <div className="mt-chart-empty">
          <FiActivity aria-hidden="true" />
          <p role="status">
            {
              {
                idle: 'Load dated reference rates to see the last 30 days.',
                loading: 'Loading USD/INR history…',
                failed: 'USD/INR history could not be loaded.',
                insufficient: 'Not enough dated observations to draw a chart.',
                done: 'History has no verified source to display.',
              }[load]
            }
          </p>
          <button
            type="button"
            className="mt-button"
            disabled={load === 'loading'}
            onClick={requestHistory}
          >
            {load === 'failed' || load === 'insufficient' ? 'Retry history' : 'Load 30-day history'}
          </button>
        </div>
      )}
    </>
  );
}

function PlenitudeStockQuoteCard({ ticker, look }) {
  const [attempt, setAttempt] = useState(0);
  const [frameHeight, setFrameHeight] = useState(290);
  const meta = getEquityMetadata(ticker);
  const quoteUrl = getNseQuoteUrl(ticker);
  const instrument = {
    type: 'EQUITY',
    instrumentId: `EQUITY:NSE:${ticker}`,
    currency: 'INR',
    displayName: meta?.name || ticker,
  };
  const embedSrc = getPlenitudeWidgetUrl('stock', { symbol: ticker }, look, instrument);
  const frameInstanceKey = `watchlist-plenitude-${ticker}-${look.theme}-${attempt}-${embedSrc || 'none'}`;
  const {
    frameRef,
    frameLoaded,
    effectiveFailed,
    isOffline,
    onFrameLoad,
    onFrameError,
  } = useEmbedFrameLifecycle({
    active: Boolean(embedSrc),
    embedSrc,
    frameInstanceKey,
  });

  useEffect(() => {
    if (!embedSrc || typeof window === 'undefined') return undefined;
    let expectedOrigin = null;
    try {
      expectedOrigin = new URL(embedSrc).origin;
    } catch {
      return undefined;
    }
    const onMessage = (event) => {
      if (event.origin !== expectedOrigin || event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.source === 'plenitude-embed' && event.data?.type === 'resize') {
        const nextHeight = Number(event.data.height);
        if (Number.isFinite(nextHeight) && nextHeight >= 180 && nextHeight <= 440) {
          setFrameHeight(Math.ceil(nextHeight) + 6);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [embedSrc, frameRef]);

  if (!embedSrc) {
    return (
      <div className="mt-watchlist-card">
        <div className="nw-deck__error" role="alert">
          <FiAlertTriangle aria-hidden="true" />
          <span>{ticker} live quote is unavailable.</span>
          {quoteUrl && (
            <a href={quoteUrl} target="_blank" rel="noopener noreferrer" className="nw-inline-link-btn">
              NSE Quote ↗
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mt-watchlist-card">
      <div className="nw-deck__frame-shell" data-theme={look.theme}>
        {effectiveFailed ? (
          <div className="nw-deck__error" role="alert">
            <FiAlertTriangle aria-hidden="true" />
            <span>{ticker} quote could not load{isOffline ? ' (offline)' : ''}.</span>
            <button type="button" className="nw-btn nw-btn--secondary" onClick={() => setAttempt((c) => c + 1)}>
              <FiRefreshCw aria-hidden="true" /> Retry
            </button>
            {quoteUrl && (
              <a href={quoteUrl} target="_blank" rel="noopener noreferrer" className="nw-inline-link-btn">
                NSE Quote ↗
              </a>
            )}
          </div>
        ) : (
          <div className="nw-deck__frame-stage" data-theme={look.theme}>
            {!frameLoaded && (
              <div className="nw-deck__loading" role="status">
                Loading {ticker} quote…
              </div>
            )}
            <iframe
              key={`${ticker}-${attempt}-${look.theme}`}
              ref={frameRef}
              data-loaded={frameLoaded ? 'true' : 'false'}
              className={`nw-deck__frame ${frameLoaded ? 'is-loaded' : 'is-loading'}`}
              style={{ height: frameHeight }}
              title={`${ticker} live NSE stock quote from Plenitude Connect`}
              sandbox={TRADINGVIEW_FRAME_SANDBOX}
              referrerPolicy="no-referrer"
              src={embedSrc}
              onLoad={onFrameLoad}
              onError={onFrameError}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function WatchlistQuotesDeck({ tickers, sessionState }) {
  const theme = useAppThemeMode();
  const look = {
    theme: theme === 'light' ? 'light' : 'dark',
    density: 'compact',
    corners: 'square',
    accent: theme === 'light' ? '056b58' : '00d4aa',
  };
  const bseTickers = tickers.filter((t) => WATCHLIST_BSE_SYMBOLS.has(t));
  const bseAllowed =
    bseTickers.length > 0 &&
    bseTickers.every((t) =>
      checkPriceSourceRequest({
        sourceId: 'tradingview-bse',
        action: 'EMBED',
        kind: 'HOSTED_VIEW',
        url: HEADLINE_INDEX_CHART_URL,
        instrument: { type: 'EQUITY', instrumentId: `EQUITY:BSE:${t}`, currency: 'INR', displayName: t },
      }).allowed
    );

  const tiers = [
    {
      id: `watchlist-plenitude-${tickers.join('-')}`,
      label: 'Plenitude Live NSE Quotes',
      shortLabel: 'Plenitude NSE',
      publisher: 'Plenitude Connect',
      kind: 'custom',
      cadence: sessionState?.isOpen === false ? CADENCE_TYPES.CLOSED : CADENCE_TYPES.HOSTED,
      cadenceLabel: sessionState?.isOpen === false ? (sessionState.label || 'After Hours') : 'Hosted',
      render: () => (
        <div className="mt-watchlist-embeds">
          {tickers.map((ticker) => (
            <PlenitudeStockQuoteCard key={ticker} ticker={ticker} look={look} />
          ))}
        </div>
      ),
    },
    ...(bseAllowed
      ? [
          {
            id: `watchlist-tv-bse-${bseTickers.join('-')}`,
            sourceId: 'tradingview-bse',
            label: 'TradingView BSE Quotes',
            shortLabel: 'BSE EOD (TV)',
            publisher: 'TradingView BSE',
            kind: 'tradingview',
            cadence: CADENCE_TYPES.EOD,
            frameHeight: Math.max(180, bseTickers.length * 60 + 24),
            frameTitle: 'Watchlist BSE stock quotes from TradingView',
            disclaimer: 'Cross-listed BSE closing quotes',
            instrument: {
              type: 'EQUITY',
              instrumentId: `EQUITY:BSE:${bseTickers[0]}`,
              currency: 'INR',
              displayName: bseTickers.join(', '),
            },
            scriptUrl: HEADLINE_INDEX_CHART_URL,
            config: {
              width: '100%',
              height: Math.max(180, bseTickers.length * 60 + 24),
              locale: 'en',
              showChart: false,
              showTabs: false,
              showSymbolLogo: false,
              tabs: [{ title: 'BSE Watchlist', symbols: bseTickers.map((t) => ({ s: `BSE:${t}`, d: t })) }],
            },
          },
        ]
      : []),
    {
      id: `watchlist-nse-links-${tickers.join('-')}`,
      label: 'Official NSE Quote Links',
      shortLabel: 'NSE Official',
      publisher: 'NSE India',
      kind: 'links',
      cadence: CADENCE_TYPES.LAST_TRADED,
      description: 'Verify official real-time order books and corporate filings on NSE India.',
      links: tickers
        .map((ticker) => ({ label: `NSE:${ticker} Official Quote`, href: getNseQuoteUrl(ticker) }))
        .filter((link) => Boolean(link.href)),
    },
  ];

  return (
    <div className="mt-watchlist-deck">
      <MultiTierDeck
        key={`watchlist-deck-${tickers.join(',')}`}
        title="Watchlist Live Quotes"
        subtitle="Plenitude NSE live cards · TradingView BSE EOD · Official NSE"
        compact
        tiers={tiers}
      />
    </div>
  );
}

export default function MarketToday({ data, error, loading, onNavigate, navigation }) {
  const { state: macro, actions } = useMacroStore();
  const { state: funds, actions: fundActions } = useFundStore();
  const { keys } = useWatchlist();
  const { state: events } = useEventsStore();
  const { state: portfolio, actions: portfolioActions } = usePortfolioStore();
  const { state: metalsState } = useCommoditiesStore();
  const { liveFeedsEnabled, setLiveFeedsEnabled, toggleLiveFeeds } = useLiveFeedsPreference();
  const [detail, setDetail] = useState(null);
  const sessionState = useMemo(() => getMarketSessionState(), []);
  useEffect(() => {
    if (!liveFeedsEnabled) return undefined;
    const lifecycle = new AbortController();
    void fundActions.hydrateSavedFunds({ signal: lifecycle.signal }).catch(() => {});
    return () => lifecycle.abort();
  }, [liveFeedsEnabled, fundActions]);

  const rates = selectTodayFx(macro.ratesByPair);
  const quote = rates.find((item) => item.id === detail);
  const marketEvents = selectTodayEvents(events.events);
  const active = portfolio.portfolios.find((item) => item.id === portfolio.activePortfolioId) || portfolio.portfolios[0];
  const ledger = replayPortfolio(active?.transactions || [], active?.manualPriceMarks || {});
  const portfolioValuation = describePortfolioValuation(active?.transactions || [], active?.manualPriceMarks || {});
  const portfolioAssetSummary = summarizePortfolioByAssetClass(ledger.positions || []);
  const populatedOtherPortfolios = portfolio.portfolios.filter(
    (item) => item.id !== active?.id && Array.isArray(item.transactions) && item.transactions.length > 0
  );
  const openPortfolioPositions = [...(ledger.positions || [])]
    .filter((pos) => pos.currentQty > 0)
    .sort((a, b) => {
      const aIsFund = a.assetType === 'FUND' || a.exchange === 'FUND';
      const bIsFund = b.assetType === 'FUND' || b.exchange === 'FUND';
      if (aIsFund !== bIsFund) return aIsFund ? 1 : -1;
      return b.remainingCostBasis - a.remainingCostBasis || a.instrumentKey.localeCompare(b.instrumentKey);
    });
  const closedPortfolioPositions = (ledger.positions || []).filter((pos) => pos.currentQty === 0);
  const valuedPortfolioPositions = openPortfolioPositions.filter(
    (pos) => pos.hasValuation && Number.isFinite(pos.currentValue)
  );
  const portfolioMarkedTotal = valuedPortfolioPositions.length > 0
    ? Math.round(valuedPortfolioPositions.reduce((sum, pos) => sum + pos.currentValue, 0) * 100) / 100
    : null;
  const portfolioDisplayValue = ledger.totalCurrentValue !== null ? ledger.totalCurrentValue : portfolioMarkedTotal;
  const quotes = selectTrackedQuoteDisplay(data);
  const saved = keys.map(fromCanonicalKey).filter(Boolean);
  const visibleSaved = saved.slice(0, 5);
  const symbol = detail?.startsWith('equity:') ? detail.slice(7) : null;
  const equity = symbol ? quotes.get(symbol) : null;
  const savedFunds = funds.savedCodes || [];

  const fxCadence = (item) => {
    if (!item?.rate) return CADENCE_TYPES.UNAVAILABLE;
    if (item.retained || item.historical || item.rate.pegDerived || item.rate.stale) {
      return CADENCE_TYPES.LAST_TRADED;
    }
    return CADENCE_TYPES.EOD;
  };

  const xauCadence = metalsState.quotes?.XAU?.cadence;
  const xagCadence = metalsState.quotes?.XAG?.cadence;
  const metalsHeaderCadence =
    xauCadence === CADENCE_TYPES.LIVE || xagCadence === CADENCE_TYPES.LIVE
      ? CADENCE_TYPES.LIVE
      : xauCadence === CADENCE_TYPES.LAST_TRADED || xagCadence === CADENCE_TYPES.LAST_TRADED
        ? CADENCE_TYPES.LAST_TRADED
        : CADENCE_TYPES.UNAVAILABLE;

  const fundCadences = savedFunds.map((code) => {
    const navState = funds.navByCode[code];
    const nav = fundActions.newestKnownNav(code);
    const obs = describeFundNav(code, nav, navState?.status);
    if (obs.value === null) return CADENCE_TYPES.UNAVAILABLE;
    return obs.retained ? CADENCE_TYPES.LAST_TRADED : CADENCE_TYPES.EOD;
  });
  const fundsHeaderCadence = !savedFunds.length
    ? null
    : fundCadences.includes(CADENCE_TYPES.EOD)
      ? CADENCE_TYPES.EOD
      : fundCadences.includes(CADENCE_TYPES.LAST_TRADED)
        ? CADENCE_TYPES.LAST_TRADED
        : CADENCE_TYPES.UNAVAILABLE;

  return (
    <div className="page-container market-today" id="market-workspace">
      <header className="mt-header">
        <div>
          <span className="mt-kicker">NWv7 MARKET DESK · MULTI-SOURCE TELEMETRY</span>
          <h1 tabIndex={-1}>
            Market Today
          </h1>
          <p>Live bullion &amp; FX references, saved funds, watchlist, and 3-tier market sources.</p>
        </div>
        <div className="mt-header-actions">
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
          <button type="button" className="mt-button" onClick={() => setDetail('status')}>
            Data status
          </button>
        </div>
      </header>

      <div className="nw-telemetry-bar" role="region" aria-label="Telemetry legend">
        <div className="nw-telemetry-bar__group">
          <span className="nw-session-pill">IST Desk · Multi-Source Resilience</span>
          <ObservationCadenceBadge cadence={CADENCE_TYPES.LIVE} compact pulse={false} />
          <ObservationCadenceBadge cadence={CADENCE_TYPES.EOD} compact />
          <ObservationCadenceBadge cadence={CADENCE_TYPES.LAST_TRADED} compact />
        </div>
        <div className="nw-telemetry-bar__group">
          <button type="button" className="nw-inline-link-btn" onClick={() => onNavigate('health')}>
            Source Coverage &amp; Health →
          </button>
        </div>
      </div>

      {navigation}

      <main id="market-overview-content" tabIndex={-1}>
        <MarketPulse
          onNavigate={onNavigate}
          fxTrend={<FxTrend state={macro} actions={actions} />}
          currencies={rates.map((item) => (
            <button type="button" className="mt-quote" key={item.id} onClick={() => setDetail(item.id)}>
              <div className="nw-metal-card__top">
                <span>{item.id}</span>
                <ObservationCadenceBadge cadence={fxCadence(item)} compact />
              </div>
              <Quote quote={item} compact />
            </button>
          ))}
        />

        {/* Precious Metals & Commodities (Auto-Loaded Gold API + 3 Fallbacks) */}
        <Panel
          title="Precious metals & commodities"
          icon={FiTrendingUp}
          badge={
            <ObservationCadenceBadge
              cadence={metalsHeaderCadence}
              compact
              sourceLabel={metalsHeaderCadence === CADENCE_TYPES.LIVE ? 'Gold API' : 'Gold API · Spot / Cached'}
            />
          }
          action={<Action onClick={() => onNavigate('currency-macro')}>All metals &amp; FX</Action>}
        >
          <SpotMetalsPanel compact />
        </Panel>

        <div className="mt-split mt-equal">
          <Panel
            title="Watchlist"
            icon={FiList}
            badge={
              visibleSaved.length > 0 && liveFeedsEnabled ? (
                <ObservationCadenceBadge
                  cadence={sessionState?.isOpen === false ? CADENCE_TYPES.CLOSED : CADENCE_TYPES.HOSTED}
                  labelOverride={sessionState?.isOpen === false ? (sessionState.label || 'After Hours') : 'Hosted'}
                  compact
                />
              ) : null
            }
            action={<Action onClick={() => onNavigate('equity')}>Manage</Action>}
          >
            {saved.length ? (
              <>
                <ul className="mt-rows">
                  {visibleSaved.map((ticker) => {
                    const row = quotes.get(ticker);
                    const meta = getEquityMetadata(ticker);

                    return (
                      <li key={ticker}>
                        <button type="button" className="mt-row" onClick={() => setDetail('equity:' + ticker)}>
                          <span>
                            <strong>{ticker}</strong>
                            <small>
                              NSE · {meta?.isCurated ? meta.name : 'Verified sources in Equity'}
                            </small>
                          </span>
                          <span>
                            {row
                              ? '₹' + formatRate.format(row.value)
                              : liveFeedsEnabled
                                ? 'Live quote ↓'
                                : 'Quote unavailable'}
                            {row && (
                              <small>
                                {row.status} · <time dateTime={row.observedAt}>{formatMarketTimestamp(row.observedAt)}</time>
                              </small>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {liveFeedsEnabled ? (
                  <WatchlistQuotesDeck tickers={visibleSaved} sessionState={sessionState} />
                ) : (
                  <div className="nw-deck__consent" style={{ marginTop: 10 }}>
                    <div className="nw-deck__consent-copy">
                      <strong>Live stock quotes paused</strong>
                      <p>Enable Live Feeds to display NSE &amp; BSE quotes for your saved watchlist inline.</p>
                    </div>
                    <div className="nw-deck__consent-actions">
                      <button
                        type="button"
                        className="nw-btn nw-btn--primary"
                        onClick={() => setLiveFeedsEnabled(true)}
                      >
                        Enable Live Feeds
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="mt-empty">No saved stocks. Add symbols in Watchlist to see them here.</p>
            )}
            {saved.length > 5 && <p className="mt-note">Showing 5 of {saved.length} saved symbols.</p>}
          </Panel>

          <Panel
            title="Mutual funds"
            icon={FiTrendingUp}
            badge={
              fundsHeaderCadence ? (
                <ObservationCadenceBadge
                  cadence={fundsHeaderCadence}
                  compact
                  sourceLabel={fundsHeaderCadence === CADENCE_TYPES.UNAVAILABLE ? undefined : 'MFapi'}
                />
              ) : null
            }
            action={<Action onClick={() => onNavigate('funds')}>Open funds</Action>}
          >
            {savedFunds.length ? (
              <ul className="mt-rows">
                {savedFunds.slice(0, 4).map((code) => {
                  const navState = funds.navByCode[code];
                  const nav = fundActions.newestKnownNav(code);
                  const obs = describeFundNav(code, nav, navState?.status);
                  const cadence = obs.value !== null
                    ? (obs.retained ? CADENCE_TYPES.LAST_TRADED : CADENCE_TYPES.EOD)
                    : CADENCE_TYPES.UNAVAILABLE;

                  return (
                    <li key={code}>
                      <button type="button" className="mt-row" onClick={() => onNavigate('funds')}>
                        <span>
                          <strong>{nav?.schemeName || `Scheme ${code}`}</strong>
                          <small>AMFI #{code}</small>
                        </span>
                        <span>
                          {obs.value !== null
                            ? '₹' + obs.value.toLocaleString('en-IN', { maximumFractionDigits: 4 })
                            : !liveFeedsEnabled && navState?.status !== 'loading'
                              ? 'Live Feeds Off'
                              : 'Checking…'}
                          <small>
                            <ObservationCadenceBadge cadence={cadence} compact />
                            {obs.date ? <> · <time dateTime={obs.date}>{obs.date}</time></> : null}
                          </small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-empty">No saved mutual funds. Search AMFI schemes in Funds to track NAVs here.</p>
            )}
          </Panel>
        </div>

        <div className="mt-split mt-equal">
          <Panel
            title="Portfolio"
            icon={FiLayers}
            badge={
              ledger.activeHoldingsCount > 0 && !ledger.hasInvalidLedger ? (
                <ObservationCadenceBadge
                  cadence={portfolioValuation.status === 'DATED' ? CADENCE_TYPES.EOD : CADENCE_TYPES.LAST_TRADED}
                  compact
                />
              ) : null
            }
            action={<Action onClick={() => onNavigate('portfolio')}>Open ledger</Action>}
          >
            {ledger.hasInvalidLedger ? (
              <p className="mt-empty">Some transactions need review before valuing this portfolio.</p>
            ) : openPortfolioPositions.length > 0 ? (
              <>
                <div className="mt-portfolio-summary">
                  <div>
                    <strong>{active?.name || 'Portfolio'}</strong>
                    <small>
                      {[
                        portfolioAssetSummary.stocks.activeCount > 0 &&
                          `${portfolioAssetSummary.stocks.activeCount} ${portfolioAssetSummary.stocks.activeCount === 1 ? 'Stock' : 'Stocks'}`,
                        portfolioAssetSummary.funds.activeCount > 0 &&
                          `${portfolioAssetSummary.funds.activeCount} ${portfolioAssetSummary.funds.activeCount === 1 ? 'Fund' : 'Funds'}`,
                      ].filter(Boolean).join(' · ')}
                    </small>
                  </div>
                  <div className="mt-portfolio-total">
                    {portfolioDisplayValue !== null ? (
                      <>
                        <strong className="nw-num-mono">₹{compactRate.format(portfolioDisplayValue)}</strong>
                        <small>
                          {valuedPortfolioPositions.length === openPortfolioPositions.length
                            ? 'Total value'
                            : `Marked (${valuedPortfolioPositions.length}/${openPortfolioPositions.length})`}
                          {' · Cost ₹' + compactRate.format(ledger.totalRemainingCostBasis)}
                        </small>
                      </>
                    ) : (
                      <>
                        <strong className="nw-num-mono">₹{compactRate.format(ledger.totalRemainingCostBasis)}</strong>
                        <small>Cost basis · Marks needed</small>
                      </>
                    )}
                  </div>
                </div>
                <ul className="mt-rows" aria-label="Portfolio holdings">
                  {openPortfolioPositions.map((pos) => {
                    const isFund = pos.assetType === 'FUND' || pos.exchange === 'FUND';
                    const equityMeta = !isFund ? getEquityMetadata(pos.symbol) : null;
                    const displayName = isFund
                      ? fundActions.newestKnownNav(pos.symbol)?.schemeName ||
                        DEMO_INSTRUMENT_LABELS[pos.instrumentKey] ||
                        'AMFI Mutual Fund'
                      : equityMeta?.name || DEMO_INSTRUMENT_LABELS[pos.instrumentKey] || `${pos.exchange} Equity`;
                    const qtyText = isFund
                      ? `${pos.currentQty.toLocaleString('en-IN', { maximumFractionDigits: 4 })} units`
                      : `${pos.currentQty} ${pos.currentQty === 1 ? 'share' : 'shares'}`;
                    const hasVal = pos.hasValuation && Number.isFinite(pos.currentValue);
                    const pnl = hasVal && Number.isFinite(pos.unrealizedPnL) ? pos.unrealizedPnL : null;
                    const pnlPct = hasVal && Number.isFinite(pos.unrealizedPnLPercent) ? pos.unrealizedPnLPercent : null;

                    return (
                      <li key={pos.instrumentKey}>
                        <button type="button" className="mt-row" onClick={() => onNavigate('portfolio')}>
                          <span>
                            <strong>
                              {pos.symbol} <span className="mt-tag">{isFund ? 'MF' : pos.exchange}</span>
                            </strong>
                            <small>
                              {displayName} · {qtyText} · Avg ₹{compactRate.format(pos.averageCost)}
                            </small>
                          </span>
                          <span>
                            <span className="nw-num-mono">
                              ₹{compactRate.format(hasVal ? pos.currentValue : pos.remainingCostBasis)}
                            </span>
                            {hasVal && pnl !== null ? (
                              <small className={pnl >= 0 ? 'mt-gain' : 'mt-loss'}>
                                {pnl >= 0 ? '+' : '-'}₹{compactRate.format(Math.abs(pnl))} ({pnlPct >= 0 ? '+' : ''}{pnlPct}%)
                                {pos.priceAsOfDate ? ` · ${pos.priceAsOfDate}` : ''}
                              </small>
                            ) : (
                              <small>Cost basis · Mark needed</small>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {closedPortfolioPositions.length > 0 && (
                  <p className="mt-note">
                    Closed: {closedPortfolioPositions.map((p) => p.symbol).join(', ')} · Realized{' '}
                    {ledger.totalRealizedPnL >= 0 ? '+' : '-'}₹{compactRate.format(Math.abs(ledger.totalRealizedPnL))}
                  </p>
                )}
              </>
            ) : closedPortfolioPositions.length > 0 ? (
              <ul className="mt-rows" aria-label="Closed portfolio holdings">
                {closedPortfolioPositions.map((pos) => {
                  const isFund = pos.assetType === 'FUND' || pos.exchange === 'FUND';
                  return (
                    <li key={pos.instrumentKey}>
                      <button type="button" className="mt-row" onClick={() => onNavigate('portfolio')}>
                        <span>
                          <strong>
                            {pos.symbol} <span className="mt-tag">{isFund ? 'MF' : pos.exchange}</span>
                          </strong>
                          <small>Closed position</small>
                        </span>
                        <span>
                          <span className="nw-num-mono">₹0.00</span>
                          <small className={pos.realizedPnL >= 0 ? 'mt-gain' : 'mt-loss'}>
                            Realized {pos.realizedPnL >= 0 ? '+' : '-'}₹{compactRate.format(Math.abs(pos.realizedPnL))}
                          </small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div>
                <p className="mt-empty">No open positions in your local ledger.</p>
                {populatedOtherPortfolios.length > 0 && (
                  <div className="nw-link-pills" style={{ marginTop: 6 }}>
                    {populatedOtherPortfolios.map((other) => (
                      <button
                        key={other.id}
                        type="button"
                        className="mt-button"
                        onClick={() => portfolioActions.switchPortfolio(other.id)}
                      >
                        Show {other.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Panel>

          <Panel
            title="What’s ahead"
            icon={FiCalendar}
            action={<Action onClick={() => onNavigate('ipo-events')}>IPO &amp; calendar</Action>}
          >
            {marketEvents.length ? (
              <ul className="mt-rows">
                {marketEvents.map((event) => (
                  <li className="mt-event" key={event.id}>
                    <span>
                      <time dateTime={event.startDate}>{event.startDate}</time>
                      {event.endDate && event.endDate !== event.startDate && (
                        <>
                          {' '}
                          to <time dateTime={event.endDate}>{event.endDate}</time>
                        </>
                      )}
                    </span>
                    <span>
                      <strong>{event.title}</strong>
                      <small>{event.authority} · IST</small>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-empty">No upcoming events with a confirmed date in this calendar.</p>
            )}
          </Panel>
        </div>
      </main>

      {detail && (
        <Detail
          title={quote?.id || (symbol ? `${symbol} · NSE` : 'Market data status')}
          onClose={() => setDetail(null)}
        >
          {quote ? (
            <div className="mt-detail-body">
              <ObservationCadenceBadge
                cadence={fxCadence(quote)}
                observedAt={quote.date}
                sourceLabel={quote.observed?.deliverySource || 'ECB/Frankfurter'}
              />
              <Quote quote={quote} />
              {quote.observed && (
                <p>
                  <FxReferenceCredit rate={quote.observed} />
                  {quote.retained && ' · Retained reference'}
                </p>
              )}
              {quote.rate?.pegDerived && (
                <p>Uses the USD/INR daily reference and the OMR/USD peg. Not a direct OMR/INR quote.</p>
              )}
              <button
                type="button"
                className="mt-button"
                disabled={macro.ratesByPair[quote.id]?.status === 'loading'}
                onClick={() => actions.fetchRate(quote.base, 'INR', { force: true }).catch(() => {})}
              >
                {macro.ratesByPair[quote.id]?.status === 'loading' ? 'Checking…' : 'Check this rate'}
              </button>
              {quote.error && (
                <p role="status">
                  {quote.usePeg
                    ? 'Direct reference check failed. The peg estimate retains its original date.'
                    : 'The last check failed. Any displayed rate retains its original date.'}
                </p>
              )}
            </div>
          ) : symbol ? (
            <div className="mt-detail-body">
              {equity ? (
                <p>
                  ₹{formatRate.format(equity.value)} · {equity.source || 'Source not provided'}
                  <br />
                  {equity.status} · As of <time dateTime={equity.observedAt}>{formatMarketTimestamp(equity.observedAt)}</time>
                </p>
              ) : liveFeedsEnabled ? (
                <WatchlistQuotesDeck tickers={[symbol]} sessionState={sessionState} />
              ) : (
                <div>
                  <p>No qualified NSE quote for this saved symbol.</p>
                  <button
                    type="button"
                    className="mt-button"
                    style={{ marginBottom: 10 }}
                    onClick={() => setLiveFeedsEnabled(true)}
                  >
                    Enable Live Feeds
                  </button>
                </div>
              )}
              <Action onClick={() => onNavigate('equity')}>Open Watchlist &amp; Sources</Action>
            </div>
          ) : (
            <div className="mt-detail-body">
              {loading && <p role="status">Checking the market publication…</p>}
              {error && (
                <p role="status">The market publication could not be checked. Currency references are dated separately.</p>
              )}
              <p>Currency cards show dates from their own sources, not a single dashboard timestamp.</p>
              <ul className="mt-rows">
                {rates.map((item) => (
                  <li className="mt-event" key={item.id}>
                    <strong>{item.id}</strong>{' '}
                    <span>
                      {item.status}
                      {item.date ? ' · ' + item.date : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <Action onClick={() => onNavigate('health')}>Open full source health</Action>
            </div>
          )}
        </Detail>
      )}
      <footer className="mt-note">Reference data only. Source times and availability differ by instrument.</footer>
    </div>
  );
}
