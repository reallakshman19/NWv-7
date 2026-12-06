import React from 'react';
import { FiAlertTriangle, FiArchive, FiClock, FiGlobe, FiMoon, FiRadio } from 'react-icons/fi';
import { CADENCE_META, CADENCE_TYPES } from '../services/fallbackChain.js';

const ICONS = Object.freeze({
  [CADENCE_TYPES.LIVE]: FiRadio,
  [CADENCE_TYPES.EOD]: FiClock,
  [CADENCE_TYPES.LAST_TRADED]: FiArchive,
  [CADENCE_TYPES.HOSTED]: FiGlobe,
  [CADENCE_TYPES.CLOSED]: FiMoon,
  [CADENCE_TYPES.UNAVAILABLE]: FiAlertTriangle,
});

const CLASS_BY_CADENCE = Object.freeze({
  [CADENCE_TYPES.LIVE]: 'nw-cadence--live',
  [CADENCE_TYPES.EOD]: 'nw-cadence--eod',
  [CADENCE_TYPES.LAST_TRADED]: 'nw-cadence--last-traded',
  [CADENCE_TYPES.HOSTED]: 'nw-cadence--hosted',
  [CADENCE_TYPES.CLOSED]: 'nw-cadence--closed',
  [CADENCE_TYPES.UNAVAILABLE]: 'nw-cadence--unavailable',
});

/**
 * Unmistakable NewsnWeather telemetry pill showing whether an observation is Live,
 * End of Day (EOD), Last Traded (retained), Hosted (Opt-in), Closed, or Unavailable.
 */
export function ObservationCadenceBadge({
  cadence = CADENCE_TYPES.UNAVAILABLE,
  tier = null,
  totalTiers = null,
  observedAt = null,
  sourceLabel = null,
  labelOverride = null,
  pulse = true,
  compact = false,
  className = '',
}) {
  const normalized = Object.hasOwn(CADENCE_META, cadence) ? cadence : CADENCE_TYPES.UNAVAILABLE;
  const meta = CADENCE_META[normalized];
  const Icon = ICONS[normalized] || FiAlertTriangle;
  const toneClass = CLASS_BY_CADENCE[normalized] || 'nw-cadence--unavailable';
  const displayLabel = labelOverride || (compact ? meta.shortLabel : meta.label);

  return (
    <span
      className={`nw-cadence ${toneClass} ${compact ? 'nw-cadence--compact' : ''} ${className}`.trim()}
      title={sourceLabel ? `${meta.label} · ${sourceLabel}` : meta.description}
    >
      {normalized === CADENCE_TYPES.LIVE && pulse && <span className="nw-cadence__pulse" aria-hidden="true" />}
      <Icon className="nw-cadence__icon" aria-hidden="true" />
      <span className="nw-cadence__label">{displayLabel}</span>
      {Number.isInteger(tier) && Number.isInteger(totalTiers) && totalTiers > 0 && (
        <span className="nw-cadence__tier">· T{tier}/{totalTiers}</span>
      )}
      {observedAt && !compact && (
        <time className="nw-cadence__time" dateTime={String(observedAt)}>
          {String(observedAt).slice(0, 16).replace('T', ' ')}
        </time>
      )}
    </span>
  );
}
