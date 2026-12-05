import React, { useId, useState } from 'react';
import { FiActivity, FiAlertTriangle, FiExternalLink, FiRefreshCw } from 'react-icons/fi';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import { getMarketSessionState } from '../../../utils/marketSession.js';
import { useAppThemeMode, useLiveFeedsPreference } from '../../services/liveFeedsPreference.js';
import { useEmbedFrameLifecycle } from '../../services/useEmbedFrameLifecycle.js';
import {
  canAttemptHeadlineChart,
  getNseHeadlineReferenceEmbed,
  getPlenitudeWidgetUrl,
  HEADLINE_INDEX_CHART_URL,
  HEADLINE_INDEX_WIDGET_URL,
  selectHeadlineIndexBoard,
} from '../indices/headlineIndexResolution.js';
import { createTradingViewFrameUrl, TRADINGVIEW_FRAME_SANDBOX } from '../providers/tradingViewFrame.js';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { MultiTierDeck } from '../../components/MultiTierDeck.jsx';
import { checkPriceSourceRequest } from '../../contracts/priceSourceQualification.js';

const benchmarks = selectHeadlineIndexBoard();
const DEFAULT_INDEX_ID = 'INDEX:BSE:SENSEX';

const NSE_CHART_PICKER = 'https://www.niftyindices.com/market-data/advanced-charting';
const NSE_HISTORY = 'https://www.niftyindices.com/reports/historical-data';
const BSE_FACTSHEETS = Object.freeze({
  'INDEX:BSE:SENSEX': ['31 Jan 2025', 'https://www.bseindices.com/Downloads/Factsheet/Factsheet_BSESENSEX_Jan2025.pdf'],
  'INDEX:BSE:BSE500': ['30 Sep 2025', 'https://www.bseindices.com/Downloads/Factsheet/Factsheet_BSE500_Sep2025.pdf'],
});

function buildIndexFallbackLinks(index) {
  const factsheet = BSE_FACTSHEETS[index.instrumentId];
  const isNse = index.exchange === 'NSE';
  const symbol = index.providerSymbol?.replace(':', '-');
  return [
    {
      label: isNse ? 'Official NSE chart picker' : `Official ${index.displayName} chart`,
      href: isNse ? NSE_CHART_PICKER : index.referenceUrl,
    },
    isNse
      ? { label: 'Official NSE quote board', href: index.referenceUrl }
      : symbol && {
          label: 'Standalone TradingView chart',
          href: `https://www.tradingview.com/symbols/${symbol}/`,
        },
    isNse
      ? { label: 'Historical closes at NSE Indices', href: NSE_HISTORY }
      : factsheet && {
          label: `BSE factsheet (${factsheet[0]}, PDF)`,
          href: factsheet[1],
        },
  ].filter(Boolean);
}

function IndexTrendDeck({ index }) {
  const isNse = index.exchange === 'NSE';
  const availableBse = canAttemptHeadlineChart(index.providerSymbol);
  const bseSymbols = availableBse
    ? [
        index,
        ...benchmarks.filter(
          (item) => item.instrumentId !== index.instrumentId && canAttemptHeadlineChart(item.providerSymbol)
        ),
      ].map((item) => ({ s: item.providerSymbol, d: item.displayName }))
    : [];

  const fallbackLinks = buildIndexFallbackLinks(index);

  const nseTiers = [
    {
      id: 'plenitude-nse-indices',
      sourceId: 'plenitude-nse-indices',
      label: 'Plenitude Indices',
      shortLabel: 'Plenitude Live',
      publisher: 'Plenitude Connect',
      cadence: CADENCE_TYPES.LIVE,
      exchangeSessionSensitive: true,
      kind: 'plenitude',
      frameHeight: 330,
      disclaimer: 'Hosted session quotes · No extraction',
      instrument: {
        type: 'INDEX',
        instrumentId: index.instrumentId,
        currency: index.currency || 'INR',
        displayName: index.displayName,
      },
      buildUrl: (look) =>
        getNseHeadlineReferenceEmbed(index.instrumentId, look) ||
        getPlenitudeWidgetUrl('indices', { list: ['nifty-50', 'nifty-bank', 'bse-sensex', 'india-vix'] }, look, {
          type: 'INDEX',
          instrumentId: index.instrumentId,
          currency: index.currency || 'INR',
          displayName: index.displayName,
        }),
    },
    {
      id: 'plenitude-market-pulse',
      sourceId: 'plenitude-nse-indices',
      label: 'Plenitude Market Today',
      shortLabel: 'Breadth & Movers',
      publisher: 'Plenitude Connect',
      cadence: CADENCE_TYPES.LIVE,
      exchangeSessionSensitive: true,
      kind: 'plenitude',
      frameHeight: 540,
      disclaimer: 'Nifty 50, Sensex, breadth & gainers/losers',
      instrument: {
        type: 'INDEX',
        instrumentId: 'INDEX:NSE:MARKETPULSE',
        currency: 'INR',
        displayName: 'India Market Pulse',
      },
      buildUrl: (look) =>
        getPlenitudeWidgetUrl('market', { count: 3 }, look, {
          type: 'INDEX',
          instrumentId: 'INDEX:NSE:MARKETPULSE',
          currency: 'INR',
          displayName: 'India Market Pulse',
        }),
    },
    {
      id: 'tradingview-bse-peer',
      sourceId: 'tradingview-bse',
      label: 'TradingView BSE EOD',
      shortLabel: 'TradingView EOD',
      publisher: 'TradingView',
      cadence: CADENCE_TYPES.EOD,
      kind: 'tradingview',
      frameHeight: 340,
      instrument: {
        type: 'INDEX',
        instrumentId: 'INDEX:BSE:SENSEX',
        currency: 'INR',
        displayName: 'BSE SENSEX & BSE 500',
      },
      scriptUrl: HEADLINE_INDEX_CHART_URL,
      disclaimer: 'BSE EOD benchmark cross-check',
      config: {
        dateRange: '1M',
        width: '100%',
        height: 340,
        locale: 'en',
        showChart: true,
        showTabs: false,
        showSymbolLogo: false,
        tabs: [{
          title: 'BSE indices',
          symbols: [
            { s: 'BSE:SENSEX', d: 'SENSEX' },
            { s: 'BSE:BSE500', d: 'BSE 500' },
          ],
        }],
      },
    },
    {
      id: 'nse-official-links',
      label: 'Official NSE Desk',
      shortLabel: 'Official NSE',
      publisher: 'NSE India',
      cadence: CADENCE_TYPES.LAST_TRADED,
      kind: 'links',
      description: `Select ${index.displayName} directly on the official NSE chart picker or historical archive.`,
      links: fallbackLinks,
    },
  ];

  const bseTiers = [
    ...(availableBse
      ? [
          {
            id: 'tradingview-bse-chart',
            sourceId: 'tradingview-bse',
            label: 'TradingView Chart (EOD)',
            shortLabel: 'TV Chart EOD',
            publisher: 'TradingView',
            cadence: CADENCE_TYPES.EOD,
            kind: 'tradingview',
            frameHeight: 360,
            instrument: {
              type: 'INDEX',
              instrumentId: index.instrumentId,
              currency: index.currency || 'INR',
              displayName: index.displayName,
            },
            scriptUrl: HEADLINE_INDEX_CHART_URL,
            disclaimer: 'End-of-day BSE level, change & 1M chart',
            config: {
              dateRange: '1M',
              width: '100%',
              height: 360,
              locale: 'en',
              showChart: true,
              showTabs: false,
              showSymbolLogo: false,
              tabs: [{ title: 'BSE indices', symbols: bseSymbols }],
            },
          },
        ]
      : []),
    {
      id: 'plenitude-bse-sensex',
      sourceId: 'plenitude-nse-indices',
      label: 'Plenitude Live Indices',
      shortLabel: 'Plenitude Live',
      publisher: 'Plenitude Connect',
      cadence: CADENCE_TYPES.LIVE,
      exchangeSessionSensitive: true,
      kind: 'plenitude',
      frameHeight: 330,
      disclaimer: 'Sensex, Nifty 50 & Nifty Bank session list',
      instrument: {
        type: 'INDEX',
        instrumentId: index.instrumentId === 'INDEX:BSE:BSE500' ? 'INDEX:BSE:SENSEX' : index.instrumentId,
        currency: index.currency || 'INR',
        displayName: index.instrumentId === 'INDEX:BSE:BSE500' ? 'BSE SENSEX & NSE Benchmarks' : index.displayName,
      },
      buildUrl: (look) =>
        getPlenitudeWidgetUrl('indices', { list: ['bse-sensex', 'nifty-50', 'nifty-bank'] }, look, {
          type: 'INDEX',
          instrumentId: index.instrumentId === 'INDEX:BSE:BSE500' ? 'INDEX:BSE:SENSEX' : index.instrumentId,
          currency: index.currency || 'INR',
          displayName: index.instrumentId === 'INDEX:BSE:BSE500' ? 'BSE SENSEX & NSE Benchmarks' : index.displayName,
        }),
    },
    ...(availableBse
      ? [
          {
            id: 'tradingview-bse-quotes',
            sourceId: 'tradingview-bse',
            label: 'TradingView Quotes',
            shortLabel: 'TV Quotes',
            publisher: 'TradingView',
            cadence: CADENCE_TYPES.EOD,
            kind: 'tradingview',
            frameHeight: 240,
            instrument: {
              type: 'INDEX',
              instrumentId: index.instrumentId,
              currency: index.currency || 'INR',
              displayName: index.displayName,
            },
            scriptUrl: HEADLINE_INDEX_WIDGET_URL,
            config: {
              title: 'BSE indices',
              width: '100%',
              height: 240,
              locale: 'en',
              showSymbolLogo: false,
              symbolsGroups: [{ name: 'BSE indices', symbols: bseSymbols.map((x) => ({ name: x.s, displayName: x.d })) }],
            },
          },
        ]
      : []),
    {
      id: 'bse-official-links',
      label: 'Official BSE Desk',
      shortLabel: 'Official BSE',
      publisher: 'BSE Indices',
      cadence: CADENCE_TYPES.LAST_TRADED,
      kind: 'links',
      description: 'Official BSE index quote board and dated factsheet PDFs.',
      links: fallbackLinks,
    },
  ];

  return (
    <div className="mt-index-trend">
      <MultiTierDeck
        title={`${index.displayName} · Sources`}
        subtitle={
          isNse
            ? 'Session feed with TradingView EOD cross-check and official NSE sources'
            : 'End-of-day BSE chart with Plenitude session and official BSE factsheet sources'
        }
        tiers={isNse ? nseTiers : bseTiers}
        fallbackLinks={fallbackLinks}
        compact
      />
    </div>
  );
}

export function MarketPulse({ currencies, fxTrend, fxTrendBase = 'USD', onNavigate }) {
  const id = useId();
  const [group, setGroup] = useState('fx');
  const [selectedId, setSelectedId] = useState(DEFAULT_INDEX_ID);
  const [showBoard, setShowBoard] = useState(false);
  const [sourceTier, setSourceTier] = useState(0); // 0: Plenitude numeric strip, 1: TradingView BSE EOD, 2: Official links
  const [inlineAttempt, setInlineAttempt] = useState(0);

  const { liveFeedsEnabled, setLiveFeedsEnabled } = useLiveFeedsPreference();
  const theme = useAppThemeMode();
  const sessionState = getMarketSessionState();

  const activeIndex = benchmarks.find((index) => index.instrumentId === selectedId) || benchmarks[0];
  const indexTrendId = id + '-index-trend';
  const fxTrendId = id + '-fx-trend';

  const look = {
    theme: theme === 'light' ? 'light' : 'dark',
    density: 'compact',
    corners: 'square',
    accent: theme === 'light' ? '056b58' : '00d4aa',
  };

  const plenitudeStripUrl = getPlenitudeWidgetUrl(
    'indices',
    { list: ['nifty-50', 'nifty-bank', 'bse-sensex', 'india-vix'] },
    look,
    {
      type: 'INDEX',
      instrumentId: 'INDEX:NSE:NIFTY50',
      currency: 'INR',
      displayName: 'India Benchmark Indices',
    }
  );

  const bseEodSymbols = benchmarks
    .filter((b) => canAttemptHeadlineChart(b.providerSymbol))
    .map((b) => ({ s: b.providerSymbol, d: b.displayName }));

  const tvStripPreflight = checkPriceSourceRequest({
    sourceId: 'tradingview-bse',
    action: 'EMBED',
    kind: 'HOSTED_VIEW',
    url: HEADLINE_INDEX_CHART_URL,
    instrument: {
      type: 'INDEX',
      instrumentId: 'INDEX:BSE:SENSEX',
      currency: 'INR',
      displayName: 'BSE SENSEX & BSE 500',
    },
  });

  const tvStripUrl = tvStripPreflight.allowed
    ? createTradingViewFrameUrl(
        HEADLINE_INDEX_CHART_URL,
        {
          dateRange: '1M',
          width: '100%',
          height: 310,
          locale: 'en',
          colorTheme: look.theme,
          showChart: true,
          showTabs: false,
          showSymbolLogo: false,
          tabs: [{ title: 'BSE indices', symbols: bseEodSymbols }],
        },
        { reportScriptError: true }
      )
    : null;

  const activeEmbedUrl = sourceTier === 0 ? plenitudeStripUrl : sourceTier === 1 ? tvStripUrl : null;
  const inlineFrameKey = `${sourceTier}-${inlineAttempt}-${look.theme}-${activeEmbedUrl || 'none'}`;
  const {
    frameRef: inlineFrameRef,
    frameLoaded: inlineLoaded,
    frameVerified: inlineVerified,
    effectiveFailed: frameLifecycleFailed,
    isOffline,
    onFrameLoad,
    onFrameError,
  } = useEmbedFrameLifecycle({
    active: liveFeedsEnabled && sourceTier < 2,
    embedSrc: activeEmbedUrl,
    frameInstanceKey: inlineFrameKey,
  });
  const effectiveInlineFailed =
    frameLifecycleFailed || (sourceTier < 2 && liveFeedsEnabled && !activeEmbedUrl);

  const resolvePlenitudeChipState = () => {
    if (!liveFeedsEnabled) {
      return { cadence: CADENCE_TYPES.HOSTED, label: 'Connect', pulse: false };
    }
    if (sourceTier === 0 && effectiveInlineFailed) {
      return { cadence: CADENCE_TYPES.UNAVAILABLE, label: null, pulse: false };
    }
    if (sessionState?.isOpen === false) {
      return { cadence: CADENCE_TYPES.CLOSED, label: sessionState?.label || 'After Hours', pulse: false };
    }
    // Cross-origin embeds must never claim LIVE from browser onLoad alone.
    if (sourceTier === 0 && inlineVerified) {
      return { cadence: CADENCE_TYPES.LIVE, label: null, pulse: true };
    }
    return {
      cadence: CADENCE_TYPES.HOSTED,
      label: sourceTier === 0 && inlineLoaded ? 'Hosted' : sourceTier === 0 ? 'Connecting' : 'Hosted',
      pulse: false,
    };
  };

  const primaryBadgeState = resolvePlenitudeChipState();
  const headerCadence =
    sourceTier === 0
      ? primaryBadgeState.cadence
      : sourceTier === 1
        ? effectiveInlineFailed
          ? CADENCE_TYPES.UNAVAILABLE
          : !liveFeedsEnabled
            ? CADENCE_TYPES.HOSTED
            : CADENCE_TYPES.EOD
        : CADENCE_TYPES.LAST_TRADED;
  const headerLabelOverride =
    sourceTier === 0
      ? primaryBadgeState.label
      : headerCadence === CADENCE_TYPES.HOSTED
        ? 'Connect'
        : null;
  const headerPulse = sourceTier === 0 && primaryBadgeState.pulse;

  const handleSelectBenchmark = (instrumentId) => {
    setSelectedId(instrumentId);
    setGroup('indices');
    setShowBoard(true);
  };

  return (
    <section className="mt-pulse-stack" aria-labelledby={id + '-heading'}>
      <div className="mt-panel">
        <div className="mt-panel-head">
          <h2 id={id + '-heading'}>
            <FiActivity aria-hidden="true" /> Market pulse
          </h2>
          <button type="button" className="mt-action" onClick={() => onNavigate('indices')}>
            All indices &amp; sectors ↗
          </button>
        </div>

        <div className="mt-pulse-switch" role="group" aria-label="Market pulse group">
          <button
            type="button"
            className="mt-button"
            aria-pressed={group === 'indices'}
            aria-controls={id + '-indices'}
            onClick={() => setGroup('indices')}
          >
            India indices
          </button>
          <button
            type="button"
            className="mt-button"
            aria-pressed={group === 'fx'}
            aria-controls={id + '-fx'}
            onClick={() => setGroup('fx')}
          >
            Currencies
          </button>
        </div>

        <div className="mt-pulse-group" id={id + '-indices'} data-selected={group === 'indices'}>
          <div className="mt-panel-head">
            <div className="nw-deck__title-row">
              <h3>India indices</h3>
              <ObservationCadenceBadge
                cadence={headerCadence}
                labelOverride={headerLabelOverride}
                pulse={headerPulse}
                sourceLabel={sessionState?.reason || 'India Index Session'}
                compact
              />
            </div>
            <div className="mt-pulse-links">
              <button
                type="button"
                className="mt-action"
                aria-expanded={showBoard}
                aria-controls={indexTrendId}
                onClick={() => {
                  setGroup('indices');
                  setShowBoard((v) => !v);
                }}
              >
                {showBoard ? 'Hide index chart' : 'Inspect individual chart'}
              </button>
            </div>
          </div>

          {/* Primary Numeric Indices Card Strip */}
          <div className="nw-inline-indices-card" data-testid="india-indices-numeric-board">
            <div className="nw-tier-rail" role="group" aria-label="India indices live sources">
              <button
                type="button"
                className={`nw-tier-chip ${sourceTier === 0 ? 'is-active' : ''}`}
                aria-pressed={sourceTier === 0}
                onClick={() => {
                  setSourceTier(0);
                  setInlineAttempt((c) => c + 1);
                }}
              >
                <span className="nw-tier-chip__index">Primary</span>
                <span className="nw-tier-chip__label">Plenitude Quotes</span>
                <ObservationCadenceBadge
                  cadence={primaryBadgeState.cadence}
                  labelOverride={primaryBadgeState.label}
                  pulse={primaryBadgeState.pulse}
                  compact
                />
              </button>
              <button
                type="button"
                className={`nw-tier-chip ${sourceTier === 1 ? 'is-active' : ''}`}
                aria-pressed={sourceTier === 1}
                onClick={() => {
                  setSourceTier(1);
                  setInlineAttempt((c) => c + 1);
                }}
              >
                <span className="nw-tier-chip__index">Source 1</span>
                <span className="nw-tier-chip__label">TradingView BSE EOD</span>
                <ObservationCadenceBadge
                  cadence={sourceTier === 1 && effectiveInlineFailed ? CADENCE_TYPES.UNAVAILABLE : CADENCE_TYPES.EOD}
                  compact
                />
              </button>
              <button
                type="button"
                className={`nw-tier-chip ${sourceTier === 2 ? 'is-active' : ''}`}
                aria-pressed={sourceTier === 2}
                onClick={() => {
                  setSourceTier(2);
                }}
              >
                <span className="nw-tier-chip__index">Source 2</span>
                <span className="nw-tier-chip__label">Official NSE / BSE</span>
                <ObservationCadenceBadge cadence={CADENCE_TYPES.LAST_TRADED} compact />
              </button>
            </div>

            {sourceTier < 2 && !liveFeedsEnabled ? (
              <div className="nw-deck__consent">
                <div className="nw-deck__consent-copy">
                  <strong>Live Index Numbers Paused ({sessionState?.label || 'IST Session'})</strong>
                  <p>
                    No open native JSON feed is bundled under free/open mode. Enable Live Feeds to display real numeric{' '}
                    <strong>NIFTY 50</strong>, <strong>NIFTY BANK</strong>, <strong>SENSEX</strong>, and{' '}
                    <strong>INDIA VIX</strong> prices inline, or open official exchange boards below.
                  </p>
                </div>
                <div className="nw-deck__consent-actions">
                  <button
                    type="button"
                    className="nw-btn nw-btn--primary"
                    onClick={() => {
                      setLiveFeedsEnabled(true);
                      setInlineAttempt((c) => c + 1);
                    }}
                  >
                    Show Live Index Numbers
                  </button>
                </div>
              </div>
            ) : sourceTier === 0 && plenitudeStripUrl ? (
              <div className="nw-deck__frame-shell" data-theme={look.theme}>
                {effectiveInlineFailed ? (
                  <div className="nw-deck__error" role="alert">
                    <FiAlertTriangle aria-hidden="true" />
                    <span>Plenitude Connect quotes could not load{isOffline ? ' (offline)' : ''}.</span>
                    <button
                      type="button"
                      className="nw-btn nw-btn--secondary"
                      onClick={() => {
                        setSourceTier(1);
                        setInlineAttempt((c) => c + 1);
                      }}
                    >
                      Try Source 1 (BSE EOD)
                    </button>
                  </div>
                ) : (
                  <div className="nw-deck__frame-stage" data-theme={look.theme}>
                    {!inlineLoaded && (
                      <div className="nw-deck__loading" role="status">
                        Connecting to Plenitude Connect…
                      </div>
                    )}
                    <iframe
                      key={`inline-plenitude-${look.theme}-${inlineAttempt}`}
                      ref={inlineFrameRef}
                      data-loaded={inlineLoaded ? 'true' : 'false'}
                      className={`nw-inline-indices-frame ${inlineLoaded ? 'is-loaded' : 'is-loading'}`}
                      style={{ height: 225 }}
                      title="India benchmark index quotes from Plenitude Connect"
                      sandbox={TRADINGVIEW_FRAME_SANDBOX}
                      referrerPolicy="no-referrer"
                      src={plenitudeStripUrl}
                      onLoad={onFrameLoad}
                      onError={onFrameError}
                    />
                  </div>
                )}
                <div className="nw-deck__attribution">
                  <span>
                    Source: <strong>Plenitude Connect</strong> · {sessionState?.label || 'IST Desk'} ({sessionState?.reason || 'Exchange hours'})
                    {inlineLoaded && !inlineVerified ? ' · Cross-origin widget status unverified' : ''}
                  </span>
                  <button
                    type="button"
                    className="nw-inline-link-btn"
                    onClick={() => {
                      setInlineAttempt((c) => c + 1);
                    }}
                  >
                    <FiRefreshCw aria-hidden="true" /> Refresh
                  </button>
                </div>
              </div>
            ) : sourceTier === 1 && tvStripUrl ? (
              <div className="nw-deck__frame-shell" data-theme={look.theme}>
                {effectiveInlineFailed ? (
                  <div className="nw-deck__error" role="alert">
                    <FiAlertTriangle aria-hidden="true" />
                    <span>TradingView did not load{isOffline ? ' (offline)' : ''}.</span>
                    <button
                      type="button"
                      className="nw-btn nw-btn--secondary"
                      onClick={() => {
                        setInlineAttempt((c) => c + 1);
                      }}
                    >
                      Reload TradingView
                    </button>
                  </div>
                ) : (
                  <div className="nw-deck__frame-stage" data-theme={look.theme}>
                    {!inlineLoaded && (
                      <div className="nw-deck__loading" role="status">
                        Loading TradingView BSE EOD chart…
                      </div>
                    )}
                    <iframe
                      key={`inline-tv-${look.theme}-${inlineAttempt}`}
                      ref={inlineFrameRef}
                      data-loaded={inlineLoaded ? 'true' : 'false'}
                      className={`nw-inline-indices-frame ${inlineLoaded ? 'is-loaded' : 'is-loading'}`}
                      style={{ height: 310 }}
                      title="BSE SENSEX and BSE 500 end-of-day chart from TradingView"
                      sandbox={TRADINGVIEW_FRAME_SANDBOX}
                      referrerPolicy="no-referrer"
                      src={tvStripUrl}
                      onLoad={onFrameLoad}
                      onError={onFrameError}
                    />
                  </div>
                )}
                <div className="nw-deck__attribution">
                  <span>
                    Source: <strong>TradingView BSE</strong> · End-of-day BSE benchmark feed
                  </span>
                  <button
                    type="button"
                    className="nw-inline-link-btn"
                    onClick={() => {
                      setSourceTier(2);
                    }}
                  >
                    Official links →
                  </button>
                </div>
              </div>
            ) : null}

            {/* Quick Benchmark Inspector & Direct Official Exchange Strip */}
            <div className="nw-inline-indices-chips" role="group" aria-label="Benchmark actions and official links">
              {benchmarks.map((index) => {
                const isSelected = showBoard && selectedId === index.instrumentId;
                return (
                  <button
                    type="button"
                    key={index.instrumentId}
                    className={`nw-tier-chip ${isSelected ? 'is-active' : ''}`}
                    aria-pressed={isSelected}
                    aria-controls={indexTrendId}
                    onClick={() => handleSelectBenchmark(index.instrumentId)}
                  >
                    <span>{index.displayName}</span>
                    <small className="nw-tier-chip__index">{index.exchange} chart</small>
                  </button>
                );
              })}
            </div>
            {(sourceTier === 2 || !liveFeedsEnabled) && (
              <div className="nw-link-pills" style={{ marginTop: 2 }}>
                {benchmarks.map((index) => (
                  <a
                    key={`link-${index.instrumentId}`}
                    href={index.referenceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nw-link-pill"
                  >
                    <span>{index.displayName} ({index.exchange})</span>
                    <FiExternalLink aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>

          <section
            className="mt-inline-index-board"
            id={indexTrendId}
            hidden={!showBoard}
            aria-labelledby={id + '-index-heading'}
          >
            <div className="mt-panel-head" style={{ marginBottom: 8 }}>
              <h2 id={id + '-index-heading'} aria-live="polite">
                <FiActivity aria-hidden="true" /> {activeIndex.displayName} trend
              </h2>
              <a
                href={activeIndex.referenceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="nw-inline-link-btn"
              >
                Official {activeIndex.exchange} <FiExternalLink aria-hidden="true" />
              </a>
            </div>
            {showBoard && <IndexTrendDeck key={selectedId} index={activeIndex} />}
          </section>
        </div>

        <div className="mt-pulse-group" id={id + '-fx'} data-selected={group === 'fx'}>
          <div className="mt-panel-head">
            <h3>Currencies</h3>
            <div className="mt-pulse-links">
              {group === 'indices' && (
                <button
                  type="button"
                  className="mt-action mt-return-fx"
                  aria-controls={fxTrendId}
                  onClick={() => setGroup('fx')}
                >
                  Show {fxTrendBase}/INR trend
                </button>
              )}
              <button type="button" className="mt-action" onClick={() => onNavigate('currency-macro')}>
                Currency &amp; commodities desk
              </button>
            </div>
          </div>
          <div className="mt-pulse">{currencies}</div>
        </div>
      </div>

      <section className="mt-panel" id={fxTrendId} aria-labelledby={id + '-fx-heading'} hidden={group !== 'fx'}>
        <h2 id={id + '-fx-heading'}>
          <FiActivity aria-hidden="true" /> {fxTrendBase}/INR trend
        </h2>
        {fxTrend}
      </section>
    </section>
  );
}
