// Provider transport only: no Main view model, section display limits or frontPage projection.
import { loadSectionsSnapshot } from '../../adapters/sectionsSnapshotLoader.js';
import { getPreferredFetchMode, FETCH_MODES } from '../../utils/fetchMode.js';
import { getRuntimeCapabilities } from '../../runtime/runtimeCapabilities.js';
import {getStorySourceFamily} from '../../services/topStories/topStoriesSourceIdentity.js';
import {expandNewsEvidenceRows} from '../../services/newsClusterEvidence.js';
import { normalizeAcquisition } from './homeSettings.js';
import { newsIdentityKey, newsUrl } from '../../services/newsStoryIdentity.js';

export function publicationTime(article) {
  if (['missing','invalid','unknown','fetch_time_fallback'].includes(String(article?.publishedAtSource || article?.timestampSource || '').toLowerCase())) return null;
  const value = article?.publishedAt === null && article?.observedAt ? null : article?.publishedAt ?? article?.pubDate ?? article?.date;
  const numeric = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value));
  let ms = numeric ? Number(value) : Date.parse(value);
  if (numeric && ms > 0 && ms < 1e12) ms *= 1000;
  return Number.isFinite(ms) && ms > 0 && ms <= Date.now() + 300000 ? ms : null;
}
export function normalizeProviderRows(rows, section) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => {
    if (!row || typeof row !== 'object') return [];
    const title = String(row.title || row.headline || '').trim();
    if (!title) return [];
    const key = newsIdentityKey(row);
    if (!key) return [];
    const {newsEvidenceRows:_newsEvidenceRows,topFeedEvidenceRows:_topFeedEvidenceRows,...report}=row;
    return [{ ...report, title, key, link: newsUrl(row), section: row.section || section, publishedAt: publicationTime(row), observedAt: Number(row.observedAt)||Date.now() }];
  });
}
export function mergeProviderRows(previous, incoming) {
  const byKey = new Map(previous.map(row => [row.key, row]));
  for (const row of incoming) {
    const old = byKey.get(row.key);
    if (!old || (row.publishedAt || 0) >= (old.publishedAt || 0)) {
      const next={...old,...row,observedAt:old?.observedAt||row.observedAt};
      if(!old||JSON.stringify(old)!==JSON.stringify(next))byKey.set(row.key,next);
    }
  }
  return [...byKey.values()];
}
export function homeSection(section){
  const key=String(section||'').toLowerCase();
  return ({tn:'chennai',tamilnadu:'chennai',muscat:'local',oman:'local',buzz:'technology'})[key]||key;
}
export function filterHomeSections(rows,sections,excludedPublishers=[]){
  const blocked=new Set(excludedPublishers);
  return rows.filter(row=>sections.includes(homeSection(row.section))&&!blocked.has(getStorySourceFamily(row)));
}
export async function acquireProviderArticles({ signal, force, onRows, onWarning, preferences }) {
  const {sections,providerMode,excludedPublishers}=normalizeAcquisition(preferences);
  if(!sections.length)return false;
  const runtime = getRuntimeCapabilities();
  const live = runtime.allowWideFeedFetch && (providerMode==='live'||(providerMode==='auto'&&getPreferredFetchMode() === FETCH_MODES.LIVE));
  if(providerMode==='live'&&!runtime.allowWideFeedFetch)onWarning('Live feeds unavailable on this host; using published providers.');
  const snapshot = async () => {
    const result = await loadSectionsSnapshot({ force, hard:force });
    if (signal.aborted) return false;
    let count = 0;
    for (const [section, rows] of Object.entries(result?.sections || {})) {
      if (section === 'frontPage' || section.toLowerCase() === 'topstories') continue;
      if(!sections.includes(homeSection(section)))continue;
      const normalized = filterHomeSections(normalizeProviderRows(expandNewsEvidenceRows(Array.isArray(rows)?rows:[]), section),sections,excludedPublishers);
      count += normalized.length;
      if (normalized.length) onRows(normalized);
    }
    if (result?.runtimeDataSource?.fallback) onWarning('Alternate published provider in use.');
    return count > 0;
  };
  const feeds = async () => {
    if (!runtime.allowWideFeedFetch || signal.aborted) return false;
    const { fetchAndParseFeed, getSectionFeedUrls } = await import('../../services/rssAggregator.js');
    const tasks = sections.flatMap(section => getSectionFeedUrls(section).map(url => ({ section, url })));
    let cursor = 0, delivered = 0, failed = 0;
    await Promise.all(Array.from({ length: Math.min(6, tasks.length) }, async () => {
      while (!signal.aborted && cursor < tasks.length) {
        const { section, url } = tasks[cursor++];
        try {
          const rows = filterHomeSections(normalizeProviderRows(await fetchAndParseFeed(url, section, { signal }), section),sections,excludedPublishers);
          if (!signal.aborted && rows.length) { delivered += rows.length; onRows(rows); }
        } catch { if (!signal.aborted) failed++; }
      }
    }));
    if (failed) onWarning('Some live feeds did not respond.');
    return delivered > 0;
  };
  let usable = false;
  if (live) {
    const results = await Promise.allSettled([snapshot(), feeds()]);
    usable = results.some(result => result.status === 'fulfilled' && result.value);
    if (results.some(result => result.status === 'rejected')) onWarning('One provider was unavailable.');
  } else {
    try { usable = await snapshot(); } catch { onWarning('Published provider unavailable.'); }
    if (!usable && !signal.aborted) {
      try { usable = await feeds(); } catch { onWarning('Live feeds unavailable.'); }
    }
  }
  if (!usable && !signal.aborted) onWarning('No matching articles received; retained articles remain available.');
  return usable;
}
