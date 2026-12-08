// Reading-only recovery. Never passed to the dataset authority, ranker, or Breaking.
import {AUTHORITY_FUTURE_SKEW_MS, AUTHORITY_MAX_AGE_MS, isAuthorityStoryUsable} from './sectionsSnapshotAuthority.js';

export const RETAINED_SECTION_WINDOW_MS = 7 * 24 * 3600000;
const lanes = ['topStories','world'];
const retained = new Map();

export function retainedSections(snapshot, now = Date.now()) {
  const at = Number(snapshot?.fetchedAt);
  if (![1,2].includes(Number(snapshot?.schemaVersion)) || !Number.isFinite(at) || at <= 0 ||
      at > now + AUTHORITY_FUTURE_SKEW_MS || now - at > RETAINED_SECTION_WINDOW_MS ||
      !snapshot.sections || typeof snapshot.sections !== 'object' || Array.isArray(snapshot.sections)) return null;
  const sections = Object.fromEntries(lanes.map(lane => [lane, (Array.isArray(snapshot.sections[lane]) ? snapshot.sections[lane] : [])
    .filter(row => {
      const time = row?.publishedAt || row?.pubDate || row?.date;
      const n = Number(time);
      const publishedAt = Number.isFinite(n) && n > 0 ? (n < 1e10 ? n * 1000 : n) : 0;
      const withdrawn = /^(withdrawn|removed|expired|retracted)$/i.test(String(row?.status || ''));
      const expired = [row?.expiryAt,row?.expiresAt].some(value => value && (Number(value) || Date.parse(value)) <= now);
      return !withdrawn && !expired && publishedAt <= at + AUTHORITY_FUTURE_SKEW_MS && isAuthorityStoryUsable(row,lane,at);
    }).slice(0,30)]));
  if (!lanes.some(lane => sections[lane].length)) return null;
  return {at, sections, contentHash:typeof snapshot.contentHash === 'string' && /^[a-f0-9]{8,64}$/i.test(snapshot.contentHash) ? snapshot.contentHash : null,
    stale:now - at > AUTHORITY_MAX_AGE_MS};
}

export function rememberSectionPublication(snapshot) {
  const candidate = retainedSections(snapshot);
  if (!candidate) return;
  for (const lane of lanes) {
    if (candidate.sections[lane].length && candidate.at > (Number(retained.get(lane)?.fetchedAt) || 0)) {
      retained.set(lane,{schemaVersion:snapshot.schemaVersion,fetchedAt:candidate.at,contentHash:candidate.contentHash,sections:{[lane]:candidate.sections[lane]}});
    }
  }
}

export function chooseRetainedSections(bundled, now = Date.now()) {
  const shared = retainedSections(bundled,now);
  return Object.fromEntries(lanes.flatMap(lane => {
    const candidates = [[retainedSections(retained.get(lane),now),'session'],[shared,'bundled']]
      .filter(([row]) => row).sort(([a],[b]) => b.at - a.at);
    const winner = candidates.find(([value]) => value.sections[lane].length);
    if (!winner) return [];
    const [value,source] = winner;
    return [[lane,{at:value.at,stale:value.stale,contentHash:value.contentHash,source,items:value.sections[lane]}]];
  }));
}
