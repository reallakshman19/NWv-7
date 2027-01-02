import React, { useCallback, useEffect, useId, useState } from 'react';
import { FaCloudDownloadAlt } from 'react-icons/fa';
import './SectionsFallbackIcon.css';
import { clearSectionsSnapshotCache } from '../adapters/sectionsSnapshotFetcher.js';
import { clearEnvelopeCache } from '../data/orchestrator/useDataset.js';
import { clearNewsCache } from '../services/rssAggregator.js';
import { useMaintenance } from '../hooks/useMaintenance.js';
import { statusCopy } from './sectionsStatusCopy.js';
import {
  getSectionsDataSource,
  getSectionsDataSourceRuntimeStatus,
  isCloudflareSectionsPreviewConfigured,
  isSectionsSourceOverrideEnabled,
  SECTIONS_DATA_SOURCES,
  SECTIONS_DATA_SOURCE_STATUS_EVENT,
  setSectionsDataSource,
} from '../utils/sectionsDataSource.js';


// Compact public status; the source selector and true-outage warning stay separate.
export function SectionsFallbackIcon() {
  const maintenance = useMaintenance();
  const [status, setStatus] = useState(getSectionsDataSourceRuntimeStatus);
  const [open, setOpen] = useState(false);
  const descriptionId = useId();
  useEffect(() => {
    const handleStatus = event => {
      const next = event.detail || null;
      setStatus(next);
      if (!next?.fallback || next?.failed || next?.effective !== SECTIONS_DATA_SOURCES.GITHUB) setOpen(false);
    };
    window.addEventListener(SECTIONS_DATA_SOURCE_STATUS_EVENT, handleStatus);
    return () => window.removeEventListener(SECTIONS_DATA_SOURCE_STATUS_EVENT, handleStatus);
  }, []);
  const usableFallback = status?.fallback && !status?.failed
    && status?.effective === SECTIONS_DATA_SOURCES.GITHUB
    && !isSectionsSourceOverrideEnabled();
  if (!usableFallback || !maintenance) return null;

  const description = statusCopy(SECTIONS_DATA_SOURCES.CLOUDFLARE_PREVIEW, status, true);
  return (
    <span className="sections-fallback-icon">
      <button type="button" className="header__action-btn sections-fallback-icon__button"
        aria-label="Sections fallback: using GitHub" aria-expanded={open}
        aria-controls={open ? descriptionId : undefined} title={description}
        onClick={() => setOpen(value => !value)} onBlur={() => setOpen(false)}
        onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>
        <FaCloudDownloadAlt aria-hidden="true" />
      </button>
      {open && <span id={descriptionId} role="status" className="sections-fallback-icon__detail">{description}</span>}
    </span>
  );
}

export default function SectionsDataSourceToggle() {
  const [source, setSource] = useState(getSectionsDataSource);
  const [runtimeStatus, setRuntimeStatus] = useState(getSectionsDataSourceRuntimeStatus);
  const previewConfigured = isCloudflareSectionsPreviewConfigured();
  const overrideEnabled = isSectionsSourceOverrideEnabled();

  useEffect(() => {
    const handleStatus = event => setRuntimeStatus(event.detail || null);
    window.addEventListener(SECTIONS_DATA_SOURCE_STATUS_EVENT, handleStatus);
    return () => window.removeEventListener(SECTIONS_DATA_SOURCE_STATUS_EVENT, handleStatus);
  }, []);

  const choose = useCallback((nextSource) => {
    if (nextSource === source) return;
    if (nextSource === SECTIONS_DATA_SOURCES.CLOUDFLARE_PREVIEW && !previewConfigured) return;
    const saved = setSectionsDataSource(nextSource);
    setSource(saved);
    clearSectionsSnapshotCache();
    clearEnvelopeCache();
    clearNewsCache();
    window.location.reload();
  }, [previewConfigured, source]);

  const cloudflareSelected = source === SECTIONS_DATA_SOURCES.CLOUDFLARE_PREVIEW;

  if (!overrideEnabled) {
    // A usable fallback is routine; keep source diagnostics in Developer Health.
    if (!runtimeStatus?.failed && runtimeStatus?.effective !== 'unavailable') return null;
    return (
      <section className="sections-source-control" aria-label="Sections data authority">
        <div className="sections-source-control__label">
          <span>Sections availability</span>
          <small aria-live="polite">{statusCopy(source, runtimeStatus, previewConfigured)}</small>
        </div>
      </section>
    );
  }

  return (
    <section className="sections-source-control" aria-label="Sections data source">
      <div className="sections-source-control__label">
        <span>Sections source</span>
        <small aria-live="polite">{statusCopy(source, runtimeStatus, previewConfigured)}</small>
      </div>
      <div className="sections-source-control__toggle" role="group" aria-label="Choose Sections data source">
        <button
          type="button"
          className={`sections-source-control__button${!cloudflareSelected ? ' sections-source-control__button--active' : ''}`}
          onClick={() => choose(SECTIONS_DATA_SOURCES.GITHUB)}
          aria-pressed={!cloudflareSelected}
        >
          GitHub
        </button>
        <button
          type="button"
          className={`sections-source-control__button${cloudflareSelected ? ' sections-source-control__button--active sections-source-control__button--preview' : ''}`}
          onClick={() => choose(SECTIONS_DATA_SOURCES.CLOUDFLARE_PREVIEW)}
          aria-pressed={cloudflareSelected}
          disabled={!previewConfigured}
          title={previewConfigured
            ? 'Use the independently acquired Cloudflare snapshot; GitHub remains the automatic fallback'
            : 'Cloudflare Preview is not configured for this build'}
        >
          Cloudflare <span>(Preview)</span>
        </button>
      </div>
    </section>
  );
}
