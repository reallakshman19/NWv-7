// Reading-only recovery. Never passed to the dataset authority or ranker.
import {AUTHORITY_FUTURE_SKEW_MS, AUTHORITY_MAX_AGE_MS, isAuthorityStoryUsable, sectionPublicationTime} from './sectionsSnapshotAuthority.js';
import {canonicalNewsUrl} from '../services/newsStoryIdentity.js';

export const RETAINED_SECTION_WINDOW_MS = 7 * 24 * 3600000;
const lanes = ['topStories','world'];
const retained = new Map();
const withdrawals = new Map();
const readers = new Set();
let revision = 0;

// The acquisition layer owns the committed reading publication. A view can
// subscribe, but cannot cancel a publication already delivered to this store.
export const getReadingPublicationRevision = () => revision;
export function subscribeReadingPublication(notify) {
  readers.add(notify);
  return () => readers.delete(notify);
}
function notifyReaders() {
  revision++;
  for (const notify of readers) {
    try { notify(); } catch { /* a subscriber cannot interrupt acquisition */ }
  }
}
const MAX_WITHDRAWALS=4096;
const publicationLink = row => canonicalNewsUrl(row?.url || row?.link || row?.guid);
const withdrawn = row => /^(withdrawn|removed|expired|retracted)$/i.test(String(row?.status || ''));

function publicationTime(snapshot,now) {
  const at=Number(snapshot?.fetchedAt);
  return [1,2].includes(Number(snapshot?.schemaVersion)) && Number.isFinite(at) && at>0 &&
    at<=now+AUTHORITY_FUTURE_SKEW_MS && now-at<=RETAINED_SECTION_WINDOW_MS &&
    snapshot.sections && typeof snapshot.sections==='object' && !Array.isArray(snapshot.sections) ? at : 0;
}

function explicitWithdrawals(snapshot,now) {
  const at=publicationTime(snapshot,now);
  if (!at) return [];
  return Object.values(snapshot.sections).flatMap(items => {
    if (!Array.isArray(items)) return [];
    return items.flatMap(row => {
      const id=withdrawn(row) && publicationLink(row);
      return id ? [[id,at]] : [];
    });
  });
}

export function rememberSectionWithdrawals(snapshot,now=Date.now()) {
  let changed = false;
  for (const [id,at] of withdrawals) if (now-at>RETAINED_SECTION_WINDOW_MS) { withdrawals.delete(id); changed = true; }
  for (const [id,at] of explicitWithdrawals(snapshot,now)) {
    if (at>(withdrawals.get(id)||0)) { withdrawals.set(id,at); changed = true; }
  }
  if (withdrawals.size>MAX_WITHDRAWALS) {
    const oldest=[...withdrawals].sort((a,b)=>a[1]-b[1]).slice(0,withdrawals.size-MAX_WITHDRAWALS);
    for (const [id] of oldest) withdrawals.delete(id);
  }
  return changed;
}

export function isPublicationArticleWithdrawn(row,at,extra=null) {
  if (withdrawn(row)) return true;
  const id=publicationLink(row);
  const newer=Math.max(withdrawals.get(id)||0,extra?.get(id)||0);
  return Number.isFinite(at) && at>0 && newer>=at;
}

export function retainedSections(snapshot, now = Date.now(), extra=null) {
  const at=publicationTime(snapshot,now);
  if (!at) return null;
  const laneAt = Object.fromEntries(lanes.map(lane => [lane,sectionPublicationTime(snapshot,lane)]));
  const sections = Object.fromEntries(lanes.map(lane => [lane, (Array.isArray(snapshot.sections[lane]) ? snapshot.sections[lane] : [])
    .filter(row => {
      const time = row?.publishedAt || row?.pubDate || row?.date;
      const n = Number(time);
      const publishedAt = Number.isFinite(n) && n > 0 ? (n < 1e10 ? n * 1000 : n) : 0;
      const expired = [row?.expiryAt,row?.expiresAt].some(value => value && (Number(value) || Date.parse(value)) <= now);
      const observed=laneAt[lane];
      return observed>0 && observed<=now+AUTHORITY_FUTURE_SKEW_MS && now-observed<=RETAINED_SECTION_WINDOW_MS && !isPublicationArticleWithdrawn(row,observed,extra) && !expired && publishedAt <= observed + AUTHORITY_FUTURE_SKEW_MS && isAuthorityStoryUsable(row,lane,observed);
    }).slice(0,30)]));
  if (!lanes.some(lane => sections[lane].length)) return null;
  return {at, laneAt, sections, contentHash:typeof snapshot.contentHash === 'string' && /^[a-f0-9]{8,64}$/i.test(snapshot.contentHash) ? snapshot.contentHash : null,
    stale:now - at > AUTHORITY_MAX_AGE_MS};
}

export function rememberSectionPublication(snapshot,{source='session'}={}) {
  // Record explicit removals before filtering rows, including withdrawals in
  // lanes whose latest copy contains no remaining usable story.
  let changed = rememberSectionWithdrawals(snapshot);
  const candidate = retainedSections(snapshot);
  for (const lane of candidate ? lanes : []) {
    if (candidate.sections[lane].length && candidate.laneAt[lane] > (Number(retained.get(lane)?.fetchedAt) || 0)) {
      retained.set(lane,{schemaVersion:snapshot.schemaVersion,fetchedAt:candidate.laneAt[lane],contentHash:candidate.contentHash,readingSource:source,sections:{[lane]:candidate.sections[lane]}});
      changed = true;
    }
  }
  if (changed) notifyReaders();
}

export function chooseRetainedSections(bundled, now = Date.now()) {
  const extra=new Map(explicitWithdrawals(bundled,now));
  const shared = retainedSections(bundled,now,extra);
  return Object.fromEntries(lanes.flatMap(lane => {
    const candidates = [[retainedSections(retained.get(lane),now,extra),retained.get(lane)?.readingSource||'session'],[shared,'bundled']]
      .filter(([row]) => row).sort(([a],[b]) => b.laneAt[lane] - a.laneAt[lane]);
    const winner = candidates.find(([value]) => value.sections[lane].length);
    if (!winner) return [];
    const [value,source] = winner;
    return [[lane,{at:value.laneAt[lane],stale:now-value.laneAt[lane]>AUTHORITY_MAX_AGE_MS,contentHash:value.contentHash,source,items:value.sections[lane]}]];
  }));
}