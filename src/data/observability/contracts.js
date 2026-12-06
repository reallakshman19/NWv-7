import {normalizeDetail} from './detailContract.js';
// Canonical, bounded receipts. Only explicit public module/provider identifiers and
// numeric metrics enter persistent history. Never include URL/query/body/error text.
export const SCHEMA_VERSION = 1;
export const OUTCOMES = Object.freeze(['started','success','empty','partial','failed','cancelled','superseded','skipped','unknown']);
export const STAGES = Object.freeze(['schedule','acquisition','normalization','filter','deduplication','ranking','storage','render','recovery','diagnostics']);
export const IMPACTS = Object.freeze(['essential','important','optional']);
export const SEVERITIES = Object.freeze(['inactive','healthy','unknown','updating','degraded','major','critical']);
const SAFE_ID = /^[a-zA-Z0-9_.:-]{1,96}$/;
export const safeId = (value, fallback = 'unknown') => typeof value === 'string' && SAFE_ID.test(value) ? value : fallback;
export const finite = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
export const timestamp = value => {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};
export const normalizeOutcome = value => OUTCOMES.includes(value) ? value : 'unknown';
export const normalizeStage = value => STAGES.includes(value) ? value : 'diagnostics';
const safeHash = value => typeof value === 'string' && /^[a-f0-9]{8,128}$/i.test(value) ? value.toLowerCase() : null;
const metricsAllowed = ['inputCount','outputCount','rejectedCount','duplicateCount','expectedCount','checkedCount','durationMs','httpStatus','droppedCount','ageMs','bytes','attemptCount','warningCount','firstDroppedSequence','lastDroppedSequence','successfulCount','failedCount','skippedCount','normalizedCount','retiredCount','visibleCount','suppressedCount'];
function safeMetrics(metrics) {
  const result = {};
  for (const key of metricsAllowed) {
    const v = finite(metrics?.[key]);
    if (v !== null && v >= 0) result[key] = v;
  }
  return result;
}
export function normalizeReceipt(raw = {}, identity = {}) {
  return {
    schemaVersion: SCHEMA_VERSION,
    sessionId: safeId(identity.sessionId),
    sequence: finite(identity.sequence),
    eventId: safeId(identity.eventId),
    observedAt: timestamp(identity.observedAt),
    buildSha: safeHash(identity.buildSha),
    runId: safeId(raw.runId),
    traceId: safeId(raw.traceId),
    spanId: safeId(raw.spanId),
    parentSpanId: safeId(raw.parentSpanId, null),
    moduleId: safeId(raw.moduleId),
    operation: safeId(raw.operation),
    scopeId: safeId(raw.scopeId, 'default'),
    stage: normalizeStage(raw.stage),
    outcome: normalizeOutcome(raw.outcome),
    reasonCodes: Array.isArray(raw.reasonCodes) ? [...new Set(raw.reasonCodes.slice(0,16).map(x => safeId(x, null)).filter(Boolean))] : [],
    producerTimestamp: timestamp(raw.producerTimestamp),
    producerClockGranularity:['instant','day','year'].includes(raw.producerClockGranularity)?raw.producerClockGranularity:null,
    producerClockLabel:typeof raw.producerClockLabel==='string'&&/^\d{4}(?:-\d{2}-\d{2}(?:T[0-9:.+-]+Z?)?)?$/.test(raw.producerClockLabel)&&raw.producerClockLabel.length<=40?raw.producerClockLabel:null,
    marketClockPolicy:['ecb-day','dated-fx'].includes(raw.marketClockPolicy)?raw.marketClockPolicy:null,
    marketState:['NOT_REQUESTED','LOADING','READY','HISTORICAL','FAILED','BLOCKED','UNVERIFIED','NO_RIGHTS','NO_RESULTS'].includes(raw.marketState)?raw.marketState:null,
    sourceObservedAt: timestamp(raw.sourceObservedAt),
    nextExpectedAt: timestamp(raw.nextExpectedAt),
    reportedFailures: Number.isInteger(raw.reportedFailures)&&raw.reportedFailures>=0?Math.min(10000,raw.reportedFailures):null,
    startedAt: timestamp(raw.startedAt),
    durationMs: Math.max(0,finite(raw.durationMs) ?? 0),
    payloadHash: safeHash(raw.payloadHash),
    configHash: safeHash(raw.configHash),
    policyVersion: safeId(raw.policyVersion, null),
    providerId: safeId(raw.providerId, null),
    // A successful request is distinct from usable data and equivalent coverage.
    usable: typeof raw.usable === 'boolean' ? raw.usable : null,
    coverage: ['full','partial','none','unknown'].includes(raw.coverage) ? raw.coverage : 'unknown',
    delivery: ['primary','fallback','retained','cache','unknown'].includes(raw.delivery) ? raw.delivery : 'unknown',
    metrics: safeMetrics(raw.metrics),
    ...(raw.detail?{detail:normalizeDetail(raw.detail)}:{}),
  };
}
export function newId(prefix = 'id') {
  try { return prefix + '-' + globalThis.crypto.randomUUID(); }
  catch { return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2); }
}
