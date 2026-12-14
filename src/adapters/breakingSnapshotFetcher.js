import {publicationFingerprint} from '../utils/publicationEdition.js';
import {sharedPublicationUrl,newestPublication} from '../utils/sharedPublication.js';
import {readPublishedSnapshot} from '../utils/publishedSnapshotFetch.js';
/**
 * breakingSnapshotFetcher.js — browser ingestion of the workflow-computed
 * breaking-news mini-snapshot (public/newsdata/breaking_latest.json).
 *
 * The workflow (fetch_breaking_news.py) decides "breaking" server-side using a
 * clean multi-source view; the browser trusts those flags instead of trying to
 * recompute breaking from a thin client-side window (which almost never fires on
 * snapshot data). Freshness is gated per-item by publishedAt — not by the
 * snapshot's fetchedAt — so a steady-state file that wasn't rewritten (no new
 * breaking) is still handled correctly.
 */

import { BREAKING_ITEM_MAX_AGE_MS, breakingTimestamp, isFreshBreakingItem } from '../services/breakingNewsService.js';
export { BREAKING_ITEM_MAX_AGE_MS };

const BREAKING_SNAPSHOT_PATH = '/newsdata/breaking_latest.json';
const BREAKING_SNAPSHOT_TTL_MS = 3 * 60 * 1000; // in-memory reuse window
// Surface a breaking item only while it is genuinely recent. This is the layer
// that prevents stale "breaking" from lingering once the event has aged out.


let memorySnapshot = null;
let pending = null,pendingVersion='';
const breakingVersion=()=>publicationFingerprint([BREAKING_SNAPSHOT_PATH.replace(/^\/+/, '')]);
let lastReadFailure = null;

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function safeText(value, fallback = '') {
  const text = String(value || '').trim();
  return text || fallback;
}

function hash(value) {
  const text = String(value || '');
  let h = 0;
  for (let index = 0; index < text.length; index += 1) {
    h = (h << 5) - h + text.charCodeAt(index);
    h |= 0;
  }
  return String(h);
}

export function isSupportedBreakingSnapshot(snapshot) {
  return Number(snapshot?.schemaVersion || 0) === 1 && Array.isArray(snapshot?.breaking);
}

export function normalizeBreakingItem(item) {
  const title = safeText(item?.title || item?.headline, 'Untitled');
  const summary = safeText(item?.summary || item?.description, '');
  const url = safeText(item?.url || item?.link, '');
  const source = safeText(item?.source || item?.sourceGroup, 'Unknown');
  const publishedAt = breakingTimestamp(item?.publishedAt);

  return {
    ...item,
    id: safeText(item?.id || hash(url || title)),
    title,
    headline: title,
    summary,
    description: summary,
    url,
    link: url,
    source,
    sourceGroup: safeText(item?.sourceGroup || source, source),
    publishedAt,
    time: new Date(publishedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    section: 'breaking',
    isBreaking: true,
    breakingScore: Number(item?.breakingScore || 0),
    breakingReasons: safeArray(item?.breakingReasons),
    sourceCount: Math.max(1, Number(item?.sourceCount || (safeArray(item?.allSources).length || 1))),
    _fromBreakingSnapshot: true,
  };
}

/**
 * Pure selector: normalize + drop aged-out items + rank by breaking score.
 * @param {object} snapshot  Parsed breaking_latest.json
 * @param {number} [now]     Override for tests
 */
export function selectFreshBreakingItems(snapshot, now = Date.now()) {
  if (!isSupportedBreakingSnapshot(snapshot)) return [];

  return safeArray(snapshot.breaking)
    .map(normalizeBreakingItem)
    .filter(item => isFreshBreakingItem(item, now))
    .sort((a, b) => (b.breakingScore - a.breakingScore) || (b.publishedAt - a.publishedAt));
}

export function getBreakingSnapshotRuntimeSummary(snapshot, now = Date.now()) {
  return {
    schemaVersion: Number(snapshot?.schemaVersion || 0),
    supported: isSupportedBreakingSnapshot(snapshot),
    fetchedAt: Number(snapshot?.fetchedAt || 0),
    ageMs: Math.max(0, now - Number(snapshot?.fetchedAt || 0)),
    contentHash: snapshot?.contentHash || '',
    totalBreaking: safeArray(snapshot?.breaking).length,
    freshBreaking: selectFreshBreakingItems(snapshot, now).length,
  };
}

function getSnapshotUrl() {
  const base = import.meta?.env?.BASE_URL || '/';
  const cleanBase = base.endsWith('/') ? base.slice(0, -1) : base;
  return `${cleanBase}${BREAKING_SNAPSHOT_PATH}?t=${Date.now()}`;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Network loader with small retry/backoff. Returns the parsed snapshot, or
 * `null` when the file is missing/unsupported (callers degrade gracefully —
 * an absent breaking file is a valid "nothing breaking" state, not an error).
 */
async function fetchBreakingSnapshot({ force = false,publicationVersion=breakingVersion() } = {}) {
  if (!force && memorySnapshot && memorySnapshot.publicationVersion===publicationVersion && Date.now() - memorySnapshot.loadedAt < BREAKING_SNAPSHOT_TTL_MS) {
    return memorySnapshot.snapshot;
  }

  lastReadFailure = null;
  const shared=sharedPublicationUrl(BREAKING_SNAPSHOT_PATH);
  if(shared){
    const result=await newestPublication([shared,getSnapshotUrl()],async url=>{
      const response=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
      const value=await readPublishedSnapshot(response);
      return isSupportedBreakingSnapshot(value)?value:null;
    },value=>value.fetchedAt);
    if(!result||memorySnapshot?.snapshot?.fetchedAt>result.at){lastReadFailure='transport';return null;}
    if(publicationVersion===breakingVersion())memorySnapshot={loadedAt:Date.now(),snapshot:result.value,publicationVersion};
    return result.value;
  }
  let response;
  const backoffs = [1000, 2000];
  for (let attempt = 0; attempt < backoffs.length + 1; attempt += 1) {
    try {
      response = await fetch(getSnapshotUrl(), {
        cache: 'no-store',
        headers: { 'cache-control': 'no-cache', pragma: 'no-cache' },
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`breaking snapshot fetch failed: HTTP ${response.status}`);
      break;
    } catch (error) {
      if (attempt >= backoffs.length) {
        lastReadFailure = 'transport';
        console.warn('[breakingSnapshotFetcher] load failed', { message: error?.message || String(error) });
        return null;
      }
      await sleep(backoffs[attempt]);
    }
  }

  try {
    const snapshot = await response.json();
    if (!isSupportedBreakingSnapshot(snapshot)) { lastReadFailure = 'schema'; return null; }
    if(publicationVersion===breakingVersion()&&!(memorySnapshot?.snapshot?.fetchedAt>snapshot.fetchedAt))memorySnapshot = { loadedAt: Date.now(), snapshot,publicationVersion };
    return snapshot;
  } catch (error) {
    lastReadFailure = 'parse';
    console.warn('[breakingSnapshotFetcher] parse failed', { message: error?.message || String(error) });
    return null;
  }
}

/** Convenience: load + select fresh items in one call. */
export async function loadFreshBreakingItems({ force = false, now = Date.now() } = {}) {
  const snapshot = await loadBreakingSnapshot({ force });
  return snapshot ? selectFreshBreakingItems(snapshot, now) : [];
}

export function loadBreakingSnapshot(options = {}) {
  const version=breakingVersion();
  if (!pending||pendingVersion!==version){
    const task=fetchBreakingSnapshot({...options,publicationVersion:version}).finally(()=>{if(pending===task)pending=null;});
    pending=task;pendingVersion=version;
  }
  return pending;
}

// Producer liveness and story eligibility are deliberately separate.
export function breakingDelivery(snapshot, now = Date.now()) {
  const items = selectFreshBreakingItems(snapshot, now);
  if (!isSupportedBreakingSnapshot(snapshot)) return { items, state: 'unavailable', producerTimestamp: null };
  const scan = snapshot.scan || {};
  const rawStamp = breakingTimestamp(scan.lastSuccessfulAt ?? snapshot.fetchedAt);
  const stamp = rawStamp > 0 && rawStamp <= now ? rawStamp : null;
  const age = stamp === null ? null : now - stamp;
  const producerAgeState = age === null ? 'unknown' : age >= 3 * 3600000 ? 'expired' : age >= 30 * 60000 ? 'overdue' : 'current';
  const scanStatus = ['success','partial','failed'].includes(scan.status) ? scan.status : 'unknown';
  const state = producerAgeState === 'expired' ? 'expired' : producerAgeState === 'overdue' ? 'overdue' :
    scanStatus === 'failed' ? 'failed' : scanStatus === 'partial' ? 'partial' :
    scanStatus === 'success' && producerAgeState === 'current' ? (items.length ? 'current' : 'healthy-empty') : 'unknown';
  return {items,state,scanStatus,producerAgeState,producerTimestamp:stamp,scan,contentHash:snapshot.contentHash};
}
export async function loadBreakingDelivery(options = {}) {
  const snapshot = await loadBreakingSnapshot(options);
  if (snapshot) return breakingDelivery(snapshot);
  return {...breakingDelivery(memorySnapshot?.snapshot), state: 'unavailable', failure: lastReadFailure || 'transport'};
}
