import React, { useId, useState } from 'react';
import { FiAlertTriangle, FiExternalLink, FiLayers, FiRefreshCw } from 'react-icons/fi';
import { CADENCE_TYPES } from '../services/fallbackChain.js';
import { getMarketSessionState } from '../../utils/marketSession.js';
import { useAppThemeMode, useLiveFeedsPreference } from '../services/liveFeedsPreference.js';
import { useEmbedFrameLifecycle } from '../services/useEmbedFrameLifecycle.js';
import { createTradingViewFrameUrl, TRADINGVIEW_FRAME_SANDBOX } from '../features/providers/tradingViewFrame.js';
import { ObservationCadenceBadge } from './ObservationCadenceBadge.jsx';
import { checkPriceSourceRequest } from '../contracts/priceSourceQualification.js';
import { GOLDPRICE_DEV_SOURCE_ID } from '../registry/sourceRegistry.js';

/**
 * Reusable NWv7 Multi-Tier Deck container.
 * Wraps up to 4 fallback tiers (Primary + 3 Fallbacks) in a consistent,
 * bespoke NWv7 shell with Live / EOD / Last Traded badges, persisted opt-in
 * gating for external frames, automatic error stepping, and official recovery links.
 */
export function MultiTierDeck({
  title,
  subtitle = null,
  tiers = [],
  initialTier = 0,
  fallbackLinks = [],
  className = '',
  compact = false,
  alwaysAllowEmbed = false,
}) {
  const headingId = useId();
  const [activeIndex, setActiveIndex] = useState(initialTier);
  const [attempt, setAttempt] = useState(0);
  const { liveFeedsEnabled, setLiveFeedsEnabled } = useLiveFeedsPreference();
  const theme = useAppThemeMode();

  const safeIndex = activeIndex >= 0 && activeIndex < tiers.length ? activeIndex : 0;
  const activeTier = tiers[safeIndex] || null;
  const isEmbedTier = Boolean(
    activeTier && ['plenitude', 'tradingview', 'goldprice'].includes(activeTier.kind)
  );
  const canRenderEmbed = alwaysAllowEmbed || liveFeedsEnabled;
  const sessionState = getMarketSessionState();

  const look = {
    theme: theme === 'light' ? 'light' : 'dark',
    density: 'compact',
    corners: 'square',
    accent: theme === 'light' ? '056b58' : '00d4aa',
  };

  let embedSrc = null;
  let preflightBlocked = false;
  if (isEmbedTier && canRenderEmbed && activeTier) {
    let candidateUrl = null;
    if (activeTier.kind === 'plenitude' && typeof activeTier.buildUrl === 'function') {
      candidateUrl = activeTier.buildUrl(look);
    } else if (activeTier.kind === 'tradingview' && activeTier.scriptUrl && activeTier.config) {
      candidateUrl = activeTier.scriptUrl;
    } else if (activeTier.url) {
      candidateUrl = activeTier.url;
    }

    const defaultSourceId =
      activeTier.kind === 'plenitude'
        ? 'plenitude-nse-indices'
        : activeTier.kind === 'tradingview'
          ? 'tradingview-bse'
          : GOLDPRICE_DEV_SOURCE_ID;
    const preflight =
      candidateUrl && activeTier.instrument
        ? checkPriceSourceRequest({
            sourceId: activeTier.sourceId || defaultSourceId,
            action: 'EMBED',
            kind: 'HOSTED_VIEW',
            url: candidateUrl,
            instrument: activeTier.instrument,
          })
        : { allowed: false, reasonCode: 'PREFLIGHT_MISSING' };

    if (preflight.allowed) {
      if (activeTier.kind === 'tradingview') {
        embedSrc = createTradingViewFrameUrl(
          activeTier.scriptUrl,
          { ...activeTier.config, colorTheme: look.theme },
          { reportScriptError: true }
        );
      } else {
        embedSrc = candidateUrl;
      }
    } else {
      preflightBlocked = true;
    }
  }

  const frameInstanceKey = `${activeTier?.id || 'none'}-${attempt}-${look.theme}-${embedSrc || 'none'}`;
  const {
    frameRef,
    frameLoaded,
    frameVerified,
    effectiveFailed,
    isOffline,
    onFrameLoad,
    onFrameError,
  } = useEmbedFrameLifecycle({
    active: isEmbedTier && canRenderEmbed,
    embedSrc,
    frameInstanceKey,
  });

  const isTierEmbed = (tier) => Boolean(tier && ['plenitude', 'tradingview', 'goldprice'].includes(tier.kind));

  const resolveTierDisplayCadence = (tier, isCurrentTier) => {
    const base = tier?.cadence || CADENCE_TYPES.UNAVAILABLE;
    if (!isTierEmbed(tier)) return base;
    if (base === CADENCE_TYPES.EOD || base === CADENCE_TYPES.LAST_TRADED) {
      return isCurrentTier && effectiveFailed ? CADENCE_TYPES.UNAVAILABLE : base;
    }
    if (!canRenderEmbed) return CADENCE_TYPES.HOSTED;
    if (isCurrentTier && effectiveFailed) return CADENCE_TYPES.UNAVAILABLE;
    if (base === CADENCE_TYPES.LIVE) {
      if (tier.exchangeSessionSensitive && sessionState?.isOpen === false) {
        return CADENCE_TYPES.CLOSED;
      }
      // Cross-origin iframes fire onLoad on blocked/error subframes too; never promote
      // to LIVE without an origin-matched postMessage handshake.
      return isCurrentTier && frameVerified ? CADENCE_TYPES.LIVE : CADENCE_TYPES.HOSTED;
    }
    return base;
  };

  const resolveTierLabelOverride = (tier, resolvedCadence, isCurrentTier = true) => {
    if (resolvedCadence === CADENCE_TYPES.CLOSED) {
      return sessionState?.label || 'Closed';
    }
    if (resolvedCadence === CADENCE_TYPES.HOSTED && tier?.cadence === CADENCE_TYPES.LIVE) {
      if (!canRenderEmbed) return tier?.cadenceLabel || 'Connect';
      if (!isCurrentTier) return tier?.cadenceLabel || 'Hosted';
      return frameLoaded ? 'Hosted' : 'Connecting';
    }
    return tier?.cadenceLabel || null;
  };

  if (!activeTier) return null;

  const selectTier = (index) => {
    setActiveIndex(index);
    setAttempt((c) => c + 1);
  };

  const stepToNextFallback = () => {
    const next = (safeIndex + 1) % tiers.length;
    selectTier(next);
  };

  const handleEnableFeeds = () => {
    setLiveFeedsEnabled(true);
    setAttempt((c) => c + 1);
  };

  return (
    <section
      className={`nw-deck ${compact ? 'nw-deck--compact' : ''} ${className}`.trim()}
      aria-labelledby={headingId}
    >
      <div className="nw-deck__head">
        <div className="nw-deck__titles">
          <div className="nw-deck__title-row">
            <h3 id={headingId} className="nw-deck__title">
              <FiLayers aria-hidden="true" /> {title}
            </h3>
            {(() => {
              const activeCadence = resolveTierDisplayCadence(activeTier, true);
              return (
                <ObservationCadenceBadge
                  cadence={activeCadence}
                  tier={safeIndex + 1}
                  totalTiers={tiers.length}
                  sourceLabel={activeTier.publisher || activeTier.label}
                  labelOverride={resolveTierLabelOverride(activeTier, activeCadence, true)}
                  observedAt={activeTier.observedAt || null}
                  pulse={!isEmbedTier || (frameVerified && !effectiveFailed)}
                  compact={compact}
                />
              );
            })()}
          </div>
          {subtitle && <p className="nw-deck__subtitle">{subtitle}</p>}
        </div>

        <div className="nw-deck__controls">
          {isEmbedTier && canRenderEmbed && (
            <button
              type="button"
              className="nw-btn nw-btn--ghost"
              onClick={() => {
                setAttempt((c) => c + 1);
              }}
              aria-label={`Reload ${activeTier.label}`}
            >
              <FiRefreshCw aria-hidden="true" /> Reload
            </button>
          )}
        </div>
      </div>

      {/* 3-Fallback / Multi-Tier Stepper Rail */}
      <div className="nw-tier-rail" role="group" aria-label={`${title} data tiers`}>
        {tiers.map((tier, idx) => {
          const isCurrent = idx === safeIndex;
          return (
            <button
              key={tier.id || `${tier.label}-${idx}`}
              type="button"
              className={`nw-tier-chip ${isCurrent ? 'is-active' : ''}`}
              aria-pressed={isCurrent}
              onClick={() => selectTier(idx)}
            >
              <span className="nw-tier-chip__index">{idx === 0 ? 'Primary' : `Source ${idx}`}</span>
              <span className="nw-tier-chip__label">{tier.shortLabel || tier.label}</span>
              {(() => {
                const chipCadence = resolveTierDisplayCadence(tier, isCurrent);
                return (
                  <ObservationCadenceBadge
                    cadence={chipCadence}
                    labelOverride={resolveTierLabelOverride(tier, chipCadence, isCurrent)}
                    pulse={isCurrent && (!isTierEmbed(tier) || (frameVerified && !effectiveFailed))}
                    compact
                  />
                );
              })()}
            </button>
          );
        })}
      </div>

      {/* Tier Body */}
      <div className="nw-deck__body">
        {activeTier.kind === 'custom' && typeof activeTier.render === 'function' ? (
          activeTier.render({ theme, stepToNextFallback })
        ) : activeTier.kind === 'links' ? (
          <div className="nw-deck__links-panel">
            <p className="nw-deck__note">
              {activeTier.description || 'Direct official exchange & statutory portals (Tier 3 recovery).'}
            </p>
            <div className="nw-link-pills">
              {(activeTier.links || fallbackLinks).map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nw-link-pill"
                >
                  <span>{link.label}</span>
                  <FiExternalLink aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
        ) : isEmbedTier && !canRenderEmbed ? (
          <div className="nw-deck__consent">
            <div className="nw-deck__consent-copy">
              <strong>Live Feed Display Ready ({tiers.length} sources configured)</strong>
              <p>
                Enabling <strong>Live Feeds</strong> connects directly from your browser to{' '}
                {activeTier.publisher || 'the selected provider'} with a no-referrer policy.
                Your preference is saved locally on this device.
              </p>
            </div>
            <div className="nw-deck__consent-actions">
              <button type="button" className="nw-btn nw-btn--primary" onClick={handleEnableFeeds}>
                Enable Live Feeds
              </button>
              {tiers.some((t) => !['plenitude', 'tradingview', 'goldprice'].includes(t.kind)) && (
                <button
                  type="button"
                  className="nw-btn nw-btn--secondary"
                  onClick={() => {
                    const localIdx = tiers.findIndex(
                      (t) => !['plenitude', 'tradingview', 'goldprice'].includes(t.kind)
                    );
                    if (localIdx >= 0) selectTier(localIdx);
                  }}
                >
                  Open Offline / Official Tier
                </button>
              )}
            </div>
          </div>
        ) : preflightBlocked ? (
          <div className="nw-deck__error" role="alert">
            <FiAlertTriangle aria-hidden="true" />
            <span>{activeTier.label} was blocked by NWv7 source qualification.</span>
            {tiers.length > 1 && (
              <button type="button" className="nw-btn nw-btn--secondary" onClick={stepToNextFallback}>
                Try Next Source
              </button>
            )}
          </div>
        ) : embedSrc ? (
          <div className="nw-deck__frame-shell" data-theme={look.theme}>
            {effectiveFailed && (
              <div className="nw-deck__error" role="alert">
                <FiAlertTriangle aria-hidden="true" />
                <span>{activeTier.label} could not load{isOffline ? ' (offline)' : ''}.</span>
                {tiers.length > 1 && (
                  <button type="button" className="nw-btn nw-btn--secondary" onClick={stepToNextFallback}>
                    Try Next Source
                  </button>
                )}
              </div>
            )}
            <div className="nw-deck__frame-stage" data-theme={look.theme} hidden={effectiveFailed}>
              {!frameLoaded && !effectiveFailed && (
                <div className="nw-deck__loading" role="status">
                  Connecting to {activeTier.publisher || activeTier.label}…
                </div>
              )}
              <iframe
                key={`${activeTier.id}-${attempt}-${look.theme}`}
                ref={frameRef}
                hidden={effectiveFailed}
                data-loaded={frameLoaded ? 'true' : 'false'}
                className={`nw-deck__frame ${frameLoaded ? 'is-loaded' : 'is-loading'}`}
                style={{ height: activeTier.frameHeight || 360 }}
                title={activeTier.frameTitle || `${title} — ${activeTier.publisher || activeTier.label}`}
                sandbox={TRADINGVIEW_FRAME_SANDBOX}
                referrerPolicy="no-referrer"
                src={embedSrc}
                onLoad={onFrameLoad}
                onError={onFrameError}
              />
            </div>
            <div className="nw-deck__attribution">
              <span>
                Source: <strong>{activeTier.publisher || activeTier.label}</strong>
                {activeTier.disclaimer ? ` · ${activeTier.disclaimer}` : ''}
                {frameLoaded && !frameVerified ? ' · Cross-origin widget status unverified' : ''}
              </span>
              {tiers.length > 1 && (
                <button type="button" className="nw-inline-link-btn" onClick={stepToNextFallback}>
                  Switch source →
                </button>
              )}
            </div>
          </div>
        ) : (
          <p className="nw-deck__note" role="status">
            Provider display unavailable for this instrument. Use the official links below.
          </p>
        )}
      </div>

      {/* Persistent Official / Recovery Strip */}
      {fallbackLinks.length > 0 && activeTier.kind !== 'links' && (
        <div className="nw-deck__footer" role="region" aria-label={`${title} official references`}>
          <span className="nw-deck__footer-label">Official verification:</span>
          <div className="nw-deck__footer-links">
            {fallbackLinks.map((link) => (
              <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">
                {link.label} ↗
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
