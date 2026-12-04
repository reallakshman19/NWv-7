import React, { useId, useState } from 'react';
import { FiAlertTriangle, FiRefreshCw } from 'react-icons/fi';
import { checkPriceSourceRequest } from '../../contracts/priceSourceQualification.js';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import { useAppThemeMode, useLiveFeedsPreference } from '../../services/liveFeedsPreference.js';
import { useEmbedFrameLifecycle } from '../../services/useEmbedFrameLifecycle.js';
import { createTradingViewFrameUrl, TRADINGVIEW_FRAME_SANDBOX } from './tradingViewFrame.js';
import '../../components/marketBento.css';
import './providers.css';

const WIDGET_SCRIPT_URL = 'https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js';
const QUOTES_WIDGET_SCRIPT_URL = 'https://s3.tradingview.com/external-embedding/embed-widget-market-quotes.js';
const GLOBAL_INDEX_REFERENCES = [
  { name: 'S&P 500', instrumentId: 'INDEX:US:SP500', publisher: 'S&P Dow Jones Indices', url: 'https://www.spglobal.com/spdji/en/indices/equity/sp-500/' },
  { name: 'Nasdaq Composite', instrumentId: 'INDEX:US:NASDAQCOMPOSITE', publisher: 'Nasdaq', url: 'https://indexes.nasdaqomx.com/Index/Overview/COMP' },
  {
    name: 'Nikkei 225', publisher: 'Nikkei Indexes', url: 'https://indexes.nikkei.co.jp/en/nkave/index?idx=nk225',
    instrumentId: 'INDEX:JP:NIKKEI225', currency: 'JPY', providerSymbol: 'INDEX:NKY',
  },
  {
    name: 'Hang Seng Index', publisher: 'Hang Seng Indexes',
    url: 'https://www.hsi.com.hk/en-hk/indexes/all-indexes/index-details/?seriesCode=hsi',
    instrumentId: 'INDEX:HK:HANGSENG', currency: 'HKD', providerSymbol: 'INDEX:HSI',
  },
  { name: 'FTSE 100', instrumentId: 'INDEX:GB:FTSE100', publisher: 'London Stock Exchange', url: 'https://www.londonstockexchange.com/en/indices/ftse-100' },
];

export function GlobalIndexReferences({ omitIndexIds = [] }) {
  const [showProvider, setShowProvider] = useState(false);
  const [providerTier, setProviderTier] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const titleId = useId();
  const theme = useAppThemeMode();
  const { liveFeedsEnabled, setLiveFeedsEnabled } = useLiveFeedsPreference();
  const include = index => !omitIndexIds.includes(index.instrumentId.replace(/^INDEX:/, 'index:'));
  const references = GLOBAL_INDEX_REFERENCES.filter(include);
  const isQuotesFallback = providerTier === 1;
  const activeScriptUrl = isQuotesFallback ? QUOTES_WIDGET_SCRIPT_URL : WIDGET_SCRIPT_URL;
  const eligibleProviderIndices = GLOBAL_INDEX_REFERENCES.filter(
    (index) =>
      index.providerSymbol &&
      checkPriceSourceRequest({
        sourceId: 'tradingview-global-indices',
        action: 'EMBED',
        kind: 'HOSTED_VIEW',
        url: activeScriptUrl,
        instrument: {
          type: 'INDEX',
          instrumentId: index.instrumentId,
          displayName: index.name,
          currency: index.currency,
        },
      }).allowed
  );
  const providerSymbols = eligibleProviderIndices
    .filter(include)
    .map(index => ({ s: index.providerSymbol, d: index.name }));
  const frameHeight = providerSymbols.length * 60 + 12;
  const providerTitle = providerSymbols.map(symbol => symbol.d).join(' and ');
  const includesHangSeng = providerSymbols.some(symbol => symbol.s === 'INDEX:HSI');

  const widgetConfig = isQuotesFallback
    ? {
        width: '100%',
        height: Math.max(frameHeight + 48, 200),
        locale: 'en',
        colorTheme: theme === 'light' ? 'light' : 'dark',
        showSymbolLogo: false,
        symbolsGroups: [{ name: 'Asia-Pacific', symbols: providerSymbols.map(({ s, d }) => ({ name: s, displayName: d })) }],
      }
    : {
        width: '100%',
        height: frameHeight,
        locale: 'en',
        colorTheme: theme === 'light' ? 'light' : 'dark',
        showChart: false,
        showTabs: false,
        showSymbolLogo: false,
        tabs: [{ title: 'Asia-Pacific', symbols: providerSymbols }],
      };

  const canRenderFrame = providerSymbols.length > 0 && providerTier < 2 && showProvider && liveFeedsEnabled;
  const embedSrc = canRenderFrame
    ? createTradingViewFrameUrl(activeScriptUrl, widgetConfig, { reportScriptError: true })
    : null;
  const frameInstanceKey = `global-tv-${providerTier}-${attempt}-${theme}-${providerSymbols.map(s => s.s).join(',')}`;
  const {
    frameRef,
    frameLoaded,
    effectiveFailed,
    isOffline,
    onFrameLoad,
    onFrameError,
  } = useEmbedFrameLifecycle({
    active: canRenderFrame,
    embedSrc,
    frameInstanceKey,
  });

  if (references.length === 0) return null;

  const headerCadence =
    providerTier === 2
      ? CADENCE_TYPES.LAST_TRADED
      : canRenderFrame && effectiveFailed
        ? CADENCE_TYPES.UNAVAILABLE
        : CADENCE_TYPES.HOSTED;
  const headerLabel =
    headerCadence === CADENCE_TYPES.HOSTED
      ? !canRenderFrame
        ? 'Opt-in · EOD'
        : frameLoaded
          ? 'Hosted · EOD'
          : 'Connecting'
      : null;

  return (
    <section className="index-sector-panel" aria-labelledby={titleId}>
      <div className="nw-deck__title-row">
        <h3 id={titleId} className="index-sector-panel__title">Global index references</h3>
        <ObservationCadenceBadge
          cadence={headerCadence}
          labelOverride={headerLabel}
          compact
          sourceLabel="3-tier Asia-Pacific & Official"
        />
      </div>
      <div className="benchmark-grid">
        {references.map(({ name, publisher, url, providerSymbol }) => (
          <div className="benchmark-card" key={name}>
            <div className="nw-metal-card__top">
              <strong>{name}</strong>
              <ObservationCadenceBadge
                cadence={providerSymbol ? CADENCE_TYPES.EOD : CADENCE_TYPES.LAST_TRADED}
                compact
              />
            </div>
            <a className="benchmark-card__link" href={url} target="_blank" rel="noopener noreferrer">
              {publisher} ↗
            </a>
          </div>
        ))}
      </div>
      {providerSymbols.length > 0 && (
        <div className="index-sector-panel__section">
          <div className="nw-tier-rail" role="group" aria-label="Global index feed tiers" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={`nw-tier-chip ${providerTier === 0 ? 'is-active' : ''}`}
              aria-pressed={providerTier === 0}
              onClick={() => setProviderTier(0)}
            >
              <span className="nw-tier-chip__index">Primary</span>
              <span className="nw-tier-chip__label">TV Overview</span>
              <ObservationCadenceBadge
                cadence={
                  providerTier === 0 && canRenderFrame && effectiveFailed
                    ? CADENCE_TYPES.UNAVAILABLE
                    : CADENCE_TYPES.HOSTED
                }
                labelOverride={
                  providerTier === 0 && canRenderFrame
                    ? effectiveFailed
                      ? null
                      : frameLoaded
                        ? 'Hosted · EOD'
                        : 'Connecting'
                    : 'Opt-in · EOD'
                }
                compact
              />
            </button>
            <button
              type="button"
              className={`nw-tier-chip ${providerTier === 1 ? 'is-active' : ''}`}
              aria-pressed={providerTier === 1}
              onClick={() => {
                setProviderTier(1);
                setAttempt((c) => c + 1);
              }}
            >
              <span className="nw-tier-chip__index">Source 1</span>
              <span className="nw-tier-chip__label">TV Quotes Table</span>
              <ObservationCadenceBadge
                cadence={
                  providerTier === 1 && canRenderFrame && effectiveFailed
                    ? CADENCE_TYPES.UNAVAILABLE
                    : CADENCE_TYPES.HOSTED
                }
                labelOverride={
                  providerTier === 1 && canRenderFrame
                    ? effectiveFailed
                      ? null
                      : frameLoaded
                        ? 'Hosted · EOD'
                        : 'Connecting'
                    : 'Opt-in · EOD'
                }
                compact
              />
            </button>
            <button
              type="button"
              className={`nw-tier-chip ${providerTier === 2 ? 'is-active' : ''}`}
              aria-pressed={providerTier === 2}
              onClick={() => setProviderTier(2)}
            >
              <span className="nw-tier-chip__index">Source 2</span>
              <span className="nw-tier-chip__label">Official Portals</span>
              <ObservationCadenceBadge cadence={CADENCE_TYPES.LAST_TRADED} compact />
            </button>
          </div>
          {providerTier < 2 ? (
            <>
              <div className="market-provider-board__controls">
                <button
                  type="button"
                  className="market-provider-board__btn"
                  aria-expanded={canRenderFrame}
                  onClick={() => {
                    if (!liveFeedsEnabled) {
                      setLiveFeedsEnabled(true);
                      setShowProvider(true);
                      setAttempt((c) => c + 1);
                      return;
                    }
                    setShowProvider((visible) => {
                      const next = !visible;
                      if (next) setAttempt((c) => c + 1);
                      return next;
                    });
                  }}
                >
                  {canRenderFrame
                    ? 'Hide Asia-Pacific quotes'
                    : !liveFeedsEnabled
                      ? 'Enable Live Feeds & load Asia-Pacific quotes'
                      : 'Load Asia-Pacific quotes from TradingView'}
                </button>
              </div>
              {canRenderFrame && (
                <div className="nw-deck__frame-shell" style={{ marginTop: 10 }}>
                  {effectiveFailed ? (
                    <div className="nw-deck__error" role="alert">
                      <FiAlertTriangle aria-hidden="true" />
                      <span>
                        TradingView Asia-Pacific quotes could not load{isOffline ? ' (offline)' : ''}.
                      </span>
                      <button
                        type="button"
                        className="nw-btn nw-btn--secondary"
                        onClick={() => setAttempt((c) => c + 1)}
                      >
                        <FiRefreshCw aria-hidden="true" /> Retry
                      </button>
                      <button
                        type="button"
                        className="nw-btn nw-btn--secondary"
                        onClick={() => setProviderTier(2)}
                      >
                        Open Source 2 (Official Portals)
                      </button>
                    </div>
                  ) : (
                    <div className="nw-deck__frame-stage">
                      {!frameLoaded && (
                        <div className="nw-deck__loading" role="status">
                          Connecting to TradingView…
                        </div>
                      )}
                      <iframe
                        key={`${providerTier}-${attempt}-${theme}`}
                        ref={frameRef}
                        data-loaded={frameLoaded ? 'true' : 'false'}
                        className="global-index-provider-frame"
                        title={providerTitle + ' from TradingView'}
                        height={isQuotesFallback ? Math.max(frameHeight + 48, 200) : frameHeight}
                        sandbox={TRADINGVIEW_FRAME_SANDBOX}
                        referrerPolicy="no-referrer"
                        src={embedSrc}
                        onLoad={onFrameLoad}
                        onError={onFrameError}
                      />
                    </div>
                  )}
                  <p className="index-sector-panel__section-desc">
                    {includesHangSeng && 'Hang Seng values are end-of-day. '}
                    Check the observation date on TradingView or switch to Source 2 official publisher links above.
                  </p>
                </div>
              )}
              {showProvider && !liveFeedsEnabled && (
                <p className="index-sector-panel__section-desc" role="status">
                  TradingView embeds are paused while Live Feeds is Off. Enable Live Feeds above or switch to Source 2 official portals.
                </p>
              )}
            </>
          ) : (
            <p className="index-sector-panel__section-desc" role="status">
              Using official exchange publisher directories above (Tier 3 static sources).
            </p>
          )}
        </div>
      )}
    </section>
  );
}
