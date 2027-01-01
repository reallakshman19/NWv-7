import React, { useEffect, useState } from 'react';
import {
  clearDiagnostics,
  listDiagnostics,
  subscribeDiagnostics,
} from '../data/diagnosticsStore.js';
import { listDatasetCache } from '../data/orchestrator/useDataset.js';
import { combineDatasetHealthEntries } from '../data/upAheadDirectPageEvidence.js';
import { combinePageProvenanceEntries } from '../data/pageProvenance.js';
import { getRuntimeCapabilities } from '../runtime/runtimeCapabilities.js';

const EDGE_DIAGNOSTIC_EVENT = 'upAheadDataset.api_edge_diagnostics';
const EDGE_DIAGNOSTIC_FIELDS = ['source', 'reason', 'freshness', 'ageSeconds'];
const ACTIVATION_STATUS_LABELS = ['configured', 'not configured', 'missing', 'unknown'];
const READINESS_COMMAND = 'npm run test:upahead-edge-readiness';
const SMOKE_COMMAND = 'VITE_API_BASE_URL=https://<worker-host> npm run test:upahead-edge-readiness -- --require-config --smoke';

// Only user click handlers call this helper; do not read a clock during render.
function getExportTimestamp() {
  return Date.now();
}

function formatTime(value) {
  if (!value) return '--';

  try {
    return new Date(value).toLocaleString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: 'short',
    });
  } catch {
    return '--';
  }
}

function getCacheSnapshot(diagnostics = []) {
  return combinePageProvenanceEntries(
    combineDatasetHealthEntries(listDatasetCache(), diagnostics), diagnostics
  );
}

const PAGE_COVERAGE_IDS = ['main', 'upAhead', 'insight', 'newspaper'];
function getPageCoverage(entries) {
  return PAGE_COVERAGE_IDS.map(page => {
    const direct = entries.find(row => row.datasetId === page + ' (page)');
    const shared = entries.find(row => row.datasetId === page);
    const entry = direct || shared;
    return {
      page,
      observed: Boolean(entry),
      source: entry?.envelope?.source || 'not observed',
      freshness: entry?.envelope?.freshness || 'unknown',
      origin: entry?.origin || (shared ? 'shared-cache' : 'not observed'),
    };
  });
}
function validationLabel(envelope) {
  return envelope?.validation?.passed === true ? 'passed'
    : envelope?.validation?.passed === false ? 'failed' : 'unknown / not evaluated';
}

function isObjectRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function formatDiagnosticValue(value) {
  if (value === null || value === undefined || value === '') return 'unknown';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function getDiagnosticDetailEntries(details = {}) {
  if (!isObjectRecord(details)) return [];
  const keys = Object.keys(details);
  const orderedKeys = [
    ...EDGE_DIAGNOSTIC_FIELDS.filter(key => keys.includes(key)),
    ...keys.filter(key => !EDGE_DIAGNOSTIC_FIELDS.includes(key)).sort(),
  ];
  return orderedKeys.map(key => [key, formatDiagnosticValue(details[key])]);
}

function getLatestUpAheadEdgeDiagnosticEvent(diagnostics = []) {
  return diagnostics
    .slice()
    .reverse()
    .find(item => item?.event === EDGE_DIAGNOSTIC_EVENT && isObjectRecord(item.details)) || null;
}

function getLatestUpAheadEdgeDiagnostics(diagnostics = []) {
  return getLatestUpAheadEdgeDiagnosticEvent(diagnostics)?.details || null;
}

function buildEdgeApiDiagnosticsExport(details) {
  if (!isObjectRecord(details)) return null;
  return {
    source: formatDiagnosticValue(details.source),
    reason: formatDiagnosticValue(details.reason),
    freshness: formatDiagnosticValue(details.freshness),
    ageSeconds: formatDiagnosticValue(details.ageSeconds),
  };
}

function readRuntimeCapabilities() {
  try {
    return getRuntimeCapabilities();
  } catch {
    return null;
  }
}

function getDatasetApiModeStatus(envelope, runtimeCapabilities) {
  if (runtimeCapabilities?.datasetRuntimeMode === 'dataset-api' || runtimeCapabilities?.canUseDatasetApi) {
    return 'configured';
  }

  if (runtimeCapabilities?.canUseDatasetApi === false || runtimeCapabilities?.datasetRuntimeMode === 'static-snapshot') {
    return 'not configured';
  }

  if (['dataset-api', 'edge', 'api'].includes(envelope?.source)) {
    return 'configured';
  }

  if (envelope?.source) {
    return 'not configured';
  }

  return 'unknown';
}

function getWorkerBaseUrlStatus(runtimeCapabilities) {
  if (!runtimeCapabilities) return 'unknown';
  if (runtimeCapabilities.configuredBackendUrl) return 'configured';
  if (runtimeCapabilities.canUseConfiguredDatasetApi === false || runtimeCapabilities.datasetApiConfigured === false) return 'missing';
  return 'unknown';
}

function DiagnosticDetails({ details }) {
  const entries = getDiagnosticDetailEntries(details);
  if (entries.length === 0) return null;

  return (
    <dl
      aria-label="diagnostic details"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
        gap: '6px 10px',
        margin: '8px 0 0',
        fontSize: 'var(--type-tiny)',
      }}
    >
      {entries.map(([key, value]) => (
        <div key={key} style={{ minWidth: 0 }}>
          <dt style={{ color: 'var(--text-muted)', textTransform: 'capitalize' }}>{key}</dt>
          <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function EdgeApiSummary({ details }) {
  if (!isObjectRecord(details)) return null;

  return (
    <div
      aria-label="Up Ahead Edge API diagnostics"
      style={{
        marginTop: '10px',
        padding: '10px',
        border: '1px solid var(--border-muted)',
        borderRadius: '10px',
        background: 'rgba(255,255,255,0.03)',
      }}
    >
      <div style={{ fontSize: 'var(--type-tiny)', color: 'var(--text-muted)', marginBottom: '6px' }}>
        Edge API
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
        <div><strong>Source:</strong> {formatDiagnosticValue(details.source)}</div>
        <div><strong>Reason:</strong> {formatDiagnosticValue(details.reason)}</div>
        <div><strong>Freshness:</strong> {formatDiagnosticValue(details.freshness)}</div>
        <div><strong>Age seconds:</strong> {formatDiagnosticValue(details.ageSeconds)}</div>
      </div>
    </div>
  );
}

function StatusField({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: 'var(--type-tiny)', color: 'var(--text-muted)', marginBottom: '2px' }}>{label}</div>
      <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{value}</div>
    </div>
  );
}

function CommandBlock({ label, command }) {
  return (
    <div>
      <div style={{ fontSize: 'var(--type-tiny)', color: 'var(--text-muted)', marginBottom: '4px' }}>{label}</div>
      <code
        style={{
          display: 'block',
          padding: '8px',
          borderRadius: '8px',
          background: 'rgba(0,0,0,0.22)',
          overflowWrap: 'anywhere',
          whiteSpace: 'normal',
        }}
      >
        {command}
      </code>
    </div>
  );
}

function UpAheadEdgeActivationStatus({ envelope, diagnosticEvent, runtimeCapabilities }) {
  const details = diagnosticEvent?.details || null;
  const datasetApiMode = getDatasetApiModeStatus(envelope, runtimeCapabilities);
  const workerBaseUrl = getWorkerBaseUrlStatus(runtimeCapabilities);

  return (
    <div
      aria-label="Up Ahead Edge Activation status"
      style={{
        marginTop: '12px',
        padding: '12px',
        border: '1px solid var(--border-muted)',
        borderRadius: '12px',
        background: 'rgba(255,255,255,0.04)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '10px' }}>
        <div>
          <div style={{ fontSize: 'var(--type-tiny)', color: 'var(--text-muted)' }}>Operator status</div>
          <h4 style={{ margin: '2px 0 0' }}>Up Ahead Edge Activation</h4>
        </div>
        <div style={{ fontSize: 'var(--type-tiny)', color: 'var(--text-muted)' }}>
          {ACTIVATION_STATUS_LABELS.join(' / ')}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
        <StatusField label="Dataset API mode" value={datasetApiMode} />
        <StatusField label="Worker/API base URL" value={workerBaseUrl} />
        <StatusField label="Latest edge source" value={formatDiagnosticValue(details?.source)} />
        <StatusField label="Latest edge reason" value={formatDiagnosticValue(details?.reason)} />
        <StatusField label="Latest edge freshness" value={formatDiagnosticValue(details?.freshness)} />
        <StatusField label="Latest edge age seconds" value={formatDiagnosticValue(details?.ageSeconds)} />
        <StatusField label="Last diagnostics timestamp" value={formatTime(diagnosticEvent?.ts)} />
      </div>

      <div style={{ display: 'grid', gap: '8px', marginTop: '12px' }}>
        <CommandBlock label="Readiness command" command={READINESS_COMMAND} />
        <CommandBlock label="Smoke command" command={SMOKE_COMMAND} />
      </div>
    </div>
  );
}

export default function DataHealthPanel({onInvestigateSections} = {}) {
  const [diagnostics, setDiagnostics] = useState(() => listDiagnostics());
  const [, setCacheVersion] = useState(0);
  const [sectionsProbe,setSectionsProbe] = useState(null);
  const verifySections = async () => {
    setSectionsProbe({pending:true});
    try { const {readCurrentSectionsDelivery} = await import('../data/observability/sectionsPublicationEvidence.js');
    setSectionsProbe(await readCurrentSectionsDelivery()); } catch {setSectionsProbe({checked:true,verified:false});}
  };

  useEffect(() => {
    const unsubscribe = subscribeDiagnostics(nextDiagnostics => {
      setDiagnostics(nextDiagnostics);
      setCacheVersion(v => v + 1);
    }, { batched: true });

    return unsubscribe;
  }, []);

  const sectionStatuses = diagnostics.findLast(row =>
    row.event === 'sections.refresh_result')?.details?.statuses || {};
  const readingByLane = ['topStories','world','timeline','newspaper'].map(lane => diagnostics.findLast(row =>
    row.event === 'sections.reading_fallback' && row.details?.lane === lane)?.details).filter(Boolean);
  const cachedEnvelopes = getCacheSnapshot(diagnostics);
  const pageCoverage = getPageCoverage(cachedEnvelopes);
  const runtimeCapabilities = readRuntimeCapabilities();
  // Raw edge observations are still useful, but are NOT matched to a
  // different cached payload or reused as proof of its effective provider.
  const rawUnlinkedEdgeDetails = getLatestUpAheadEdgeDiagnostics(diagnostics);

  const exportPayload = () => {
    const exportTimestamp = getExportTimestamp();
    const payload = {
      exportedAt: exportTimestamp,
      sectionRefresh: sectionStatuses,
      lastReadingFallbacks: readingByLane,
      publicSectionsVerification: sectionsProbe?.checked ? sectionsProbe : null,
      diagnostics,
      datasets: cachedEnvelopes.map(({ datasetId, envelope }) => ({
        datasetId,
        ok: envelope?.ok,
        source: envelope?.source,
        freshness: envelope?.freshness,
        fallbackUsed: envelope?.fallbackUsed,
        payloadHash: envelope?.payloadHash,
        fetchedAt: envelope?.fetchedAt,
        lastGoodAt: envelope?.lastGoodAt,
        validation: envelope?.validation,
        slo: envelope?.slo,
        error: envelope?.error,
        edgeApiDiagnostics: datasetId === 'upAhead (page)'
          ? buildEdgeApiDiagnosticsExport(envelope?.edgeApiDiagnostics)
          : null,
        providerProvenance: envelope?.providerProvenance || null,
        attemptId: envelope?.attemptId || null,
        validationState: validationLabel(envelope),
        evidenceClass: envelope?.providerProvenance ? 'direct-page-receipt'
          : 'local-envelope-cache',
      })),
    };

    const text = JSON.stringify(payload, null, 2);

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }

    if (
      typeof document !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined'
    ) {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');

      anchor.href = url;
      anchor.download = `data-health-${exportTimestamp}.json`;
      anchor.click();

      URL.revokeObjectURL(url);
    }
  };

  return (
    <section className="modern-card" data-testid="data-health-panel" style={{ padding: '16px' }}>
      {(Object.keys(sectionStatuses).length > 0 || readingByLane.length > 0) && (
        <section aria-label="Latest Sections refresh">
          <h2>Latest Sections refresh</h2>
          {readingByLane.length > 0 && <div>
            <h3>Last reading fallback observed in this session</h3>
            <p>This records what was shown during a fallback, not what the site currently serves.</p>
            <ul>{readingByLane.map(row => <li key={row.lane}>
              {({topStories:'Top Stories',world:'World',timeline:'Timeline',newspaper:'Newspaper'})[row.lane]}: {row.stale?'Refresh delayed':'Last available snapshot'} ·
              {' '}{row.source==='bundled'?'Bundled snapshot':'Previously verified in this session'} ·
              {' '}Last updated {formatTime(row.at)}
            </li>)}</ul>
          </div>}
                    {onInvestigateSections && <button type="button" onClick={()=>onInvestigateSections(readingByLane.find(row=>row.traceId)?.traceId)}>Investigate Sections</button>}
          <button type="button" onClick={verifySections} disabled={sectionsProbe?.pending}>Verify live snapshot</button>
          {sectionsProbe && <p role="status">{sectionsProbe.pending ? 'Checking the public snapshot…'
            : !sectionsProbe.verified ? 'Live Sections not verified against the Pages receipt. Collector health is not known from this check.'
            : 'Public snapshot verified · '+(sectionsProbe.fresh?'Fresh':'Refresh delayed')+' · '+formatTime(sectionsProbe.at)
              + (sectionsProbe.fresh && sectionsProbe.contentHash && readingByLane.some(row=>row.at<sectionsProbe.at && row.contentHash && row.contentHash!==sectionsProbe.contentHash)
                ? ' · This is newer than the last fallback observed in this session.' : '')}</p>}
          <ul>
            {Object.entries(sectionStatuses).map(([key, row]) => (
              <li key={key}>{key === 'frontPage' ? 'Top Stories' : key}: {row.state}
                {' · Checked '}{formatTime(row.checkedAt)}
                {' · Last success '}{formatTime(row.lastSuccessAt)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="modern-card__header">
        <div>
          <div className="topline__label">Runtime diagnostics</div>
          <h2 className="modern-card__title">Data Health</h2>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => clearDiagnostics()}
          >
            Clear diagnostics
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={exportPayload}
          >
            Export JSON
          </button>
        </div>
      </div>

      <div style={{ marginTop: '14px' }} aria-label="Page coverage in this browser session">
        <h3>Page coverage (this browser session)</h3>
        <p style={{ fontSize: 'var(--type-tiny)', color: 'var(--text-muted)' }}>
          Not observed means no current-session receipt; it does not prove a route failed.
          An envelope or receipt is not proof of a fresh Cloudflare epoch.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {pageCoverage.map(row => (
            <span key={row.page} className="data-state-badge" data-testid={`a10-coverage-${row.page}`}>
              {row.page}: {row.observed
                ? `${row.source} · ${row.freshness} · ${row.origin}`
                : 'not observed'}
            </span>
          ))}
        </div>
      </div>

      {rawUnlinkedEdgeDetails && (
        <p style={{ fontSize: 'var(--type-tiny)', color: 'var(--text-muted)' }}>
          Unlinked historical Up Ahead edge telemetry is available in Recent diagnostics.
          It is not proof of the selected page or cached dataset source.
        </p>
      )}

      <div style={{ display: 'grid', gap: '12px', marginTop: '16px' }}>
        {cachedEnvelopes.length === 0 ? (
          <div className="empty-state" style={{ padding: '16px' }}>
            No cached dataset envelopes yet. Open a migrated tab to populate this panel.
          </div>
        ) : cachedEnvelopes.map(({ datasetId, envelope }) => (
          <div key={datasetId} className="modern-card" style={{ padding: '12px', background: 'var(--bg-secondary)' }}>
            <h3 style={{ margin: '0 0 8px' }}>{datasetId}</h3>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px' }}>
              <div><strong>Status:</strong> {envelope?.ok ? 'ok' : 'degraded'}</div>
              <div><strong>Source:</strong> {(envelope?.sourceMode === 'dataset-api' || envelope?.data?.sourceMode === 'dataset-api') ? 'Worker API (snapshot-backed)' : (envelope?.source || '--')}</div>
              {envelope?.providerProvenance && (
                <div><strong>Effective provider:</strong> {envelope.providerProvenance.effectiveProvider || '--'}</div>
              )}
              <div><strong>Freshness:</strong> {envelope?.freshness || '--'}</div>
              <div><strong>Fallback:</strong> {envelope?.fallbackUsed ? 'yes' : 'no'}</div>
              <div><strong>Local payload checksum:</strong> {envelope?.payloadHash || '--'}</div>
              <div><strong>Last good:</strong> {formatTime(envelope?.lastGoodAt)}</div>
              <div><strong>Validation:</strong> {validationLabel(envelope)}</div>
              <div><strong>SLO score:</strong> {envelope?.slo?.score ?? '--'}</div>
            </div>

            {(datasetId === 'upAhead' || datasetId === 'upAhead (page)') && (
              <>
                <UpAheadEdgeActivationStatus
                  envelope={envelope}
                  diagnosticEvent={datasetId === 'upAhead (page)'
                    ? diagnostics.find(event => event.id === envelope?.edgeDiagnosticEventId) || null
                    : null}
                  runtimeCapabilities={runtimeCapabilities}
                />
                <EdgeApiSummary details={datasetId === 'upAhead (page)'
                  ? envelope?.edgeApiDiagnostics
                  : null} />
              </>
            )}

            {envelope?.error && (
              <div style={{ marginTop: '8px', color: 'var(--accent-danger)' }}>
                {envelope.error}
              </div>
            )}
          </div>
        ))}
      </div>

      <div style={{ marginTop: '20px' }}>
        <h3>Recent diagnostics ({diagnostics.length})</h3>

        <div style={{ display: 'grid', gap: '8px' }}>
          {diagnostics.slice(-20).reverse().map(item => (
            <div
              key={item.id}
              className="modern-card"
              style={{ padding: '10px', background: 'rgba(255,255,255,0.03)' }}
            >
              <div style={{ fontSize: 'var(--type-tiny)', color: 'var(--text-muted)' }}>
                {formatTime(item.ts)} · {item.datasetId} · {item.severity}
              </div>
              <div style={{ fontWeight: 600 }}>{item.event}</div>
              {item.message && <div style={{ fontSize: 'var(--type-small)' }}>{item.message}</div>}
              <DiagnosticDetails details={item.details} />
            </div>
          ))}

          {diagnostics.length === 0 && (
            <div className="empty-state" style={{ padding: '12px' }}>
              No diagnostics recorded.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
