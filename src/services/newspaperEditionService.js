import { loadSectionsSnapshot } from '../adapters/sectionsSnapshotFetcher.js';
import { isLocalAppPreview, readPublishedSnapshot } from '../utils/publishedSnapshotFetch.js';
import {beginOperation} from '../data/diagnosticsStore.js';
import {linkResult} from '../data/observability/resultTrace.js';
import {beginProviderAttempt,httpReceipt,exceptionReceipt} from '../data/observability/providerReceipt.js';

export const NEWSPAPER_MAX_AGE_MS = 48 * 60 * 60 * 1000;
export const PAPER_SOURCES = Object.freeze({
  THE_HINDU: { id: 'THE_HINDU', label: 'The Hindu', lang: 'en', domain: 'thehindu.com', url: 'https://www.thehindu.com/' },
  INDIAN_EXPRESS: { id: 'INDIAN_EXPRESS', label: 'Indian Express', lang: 'en', domain: 'indianexpress.com', url: 'https://indianexpress.com/' },
  DINAMANI: { id: 'DINAMANI', label: 'Dinamani', lang: 'ta', domain: 'dinamani.com', url: 'https://www.dinamani.com/' },
  DAILY_THANTHI: { id: 'DAILY_THANTHI', label: 'Daily Thanthi', lang: 'ta', domain: 'dailythanthi.com', url: 'https://www.dailythanthi.com/' },
});

export function newspaperTimestamp(value) {
  if (value == null || value === '') return 0;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 1e11 ? numeric * 1000 : numeric;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function fresh(value, now) {
  const timestamp = newspaperTimestamp(value);
  return timestamp > 0 && timestamp <= now + 5 * 60 * 1000 && now - timestamp <= NEWSPAPER_MAX_AGE_MS;
}

export function normalizePublisherPreview(article) {
  // Preview text must come from the verified direct publisher feed, not
  // Google discovery snippets, a headline, or a previous edition.
  if (article?.acquiredVia !== 'publisher-rss'
    || article?.previewMethod !== 'publisher-rss-excerpt'
    || typeof article?.preview !== 'string') return '';
  const text = article.preview.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length >= 45 && text.length <= 241 ? text : '';
}

function host(url) {
  try { const parsed = new URL(url); return /^https?:$/.test(parsed.protocol) && !parsed.username && !parsed.password
    ? parsed.hostname.toLowerCase().replace(/^www\./, '') : ''; } catch { return ''; }
}

export function isPublisherArticle(article, sourceId) {
  const source = PAPER_SOURCES[sourceId];
  if (!source) return false;
  const articleHost = host(article?.link || article?.url);
  if (articleHost === source.domain || articleHost.endsWith(`.${source.domain}`)) return true;
  // Google discovery links retain the publisher's source URL. A newspaper
  // selector must never re-label another publisher's or an unverified story.
  if (articleHost !== 'news.google.com') return false;
  const publisher = host(article.publisherUrl || article.sourceUrl);
  return publisher === source.domain || publisher.endsWith(`.${source.domain}`);
}

export function normalizeNewspaperEdition(payload, now = Date.now()) {
  const lastUpdated = newspaperTimestamp(payload?.lastUpdated || payload?.fetchedAt);
  if (!fresh(lastUpdated, now)) throw new Error('Newspaper edition is older than 48 hours or has no valid publication time.');
  const sources = {};
  const sourceStatus = {};
  for (const [sourceId, meta] of Object.entries(PAPER_SOURCES)) {
    const seenLinks = new Set();
    const seenTitles = new Set();
    sources[sourceId] = (Array.isArray(payload.sources?.[sourceId]) ? payload.sources[sourceId] : []).flatMap(section => {
      const articles = [];
      for (const article of (Array.isArray(section.articles) ? section.articles : [])) {
        if (articles.length >= 10) break;
        const link = article?.link || article?.url;
        const title = String(article?.title || '').trim();
        const key = title.toLowerCase().replace(/\s+/g, ' ');
        const confidence = String(article?.timestampConfidence || '').toLowerCase();
        const timestampSource = String(article?.publishedAtSource || article?.timestampSource || '').toLowerCase();
        if (!title || !link || confidence === 'low'
          || ['fetch_time_fallback', 'missing', 'invalid', 'unknown'].includes(timestampSource)
          || !fresh(article.publishedAt || article.pubDate || article.date, now)
          || !isPublisherArticle(article, sourceId) || seenLinks.has(link) || seenTitles.has(key)) continue;
        seenLinks.add(link);
        seenTitles.add(key);
        const preview = host(link) === meta.domain || host(link).endsWith(`.${meta.domain}`)
          ? normalizePublisherPreview(article) : '';
        const { preview: _unverifiedPreview, previewMethod: _unverifiedMethod, ...safeArticle } = article;
        articles.push({ ...safeArticle, link,
          publishedAt: newspaperTimestamp(article.publishedAt || article.pubDate || article.date),
          source: meta.label,
          ...(preview ? { preview, previewMethod: 'publisher-rss-excerpt' } : {}) });
      }
      if (!articles.length) return [];
      return [{ page: section.page || 'Latest headlines', articles }];
    });
    const count = sources[sourceId].reduce((total, section) => total + section.articles.length, 0);
    const latestPublishedAt = Math.max(0, ...sources[sourceId].flatMap(section=>section.articles.map(row=>row.publishedAt))) || null;
    sourceStatus[sourceId] = { count, status: count ? 'current' : 'unavailable', latestPublishedAt,
      acquiredAt: count ? lastUpdated : null,
      route: count ? payload.provenance === 'current-sections-publisher-headlines' ? 'sections' : 'publisher' : null,
      detail: count ? 'Publisher headlines from the last 48 hours.' : 'No verified current headlines available. Open the publisher or retry.',
      acquisition: payload.sourceStatus?.[sourceId] || null };
  }
  if (!Object.values(sourceStatus).some(status => status.count)) throw new Error('No verified newspaper headlines from the last 48 hours.');
  return { sources, lastUpdated, sourceStatus, provenance: payload.provenance || 'publisher-rss' };
}

export function newspaperPublicationUrls() {
  const deployed = `${import.meta.env.BASE_URL || './'}data/epaper_data.json`;
  const location = globalThis.window?.location;
  return location?.origin === 'https://reallakshman19.github.io'
    && (location.pathname === '/NWv-7' || location.pathname.startsWith('/NWv-7/'))
    ? ['https://raw.githubusercontent.com/reallakshman19/NWv-7/main/public/data/epaper_data.json', deployed]
    : isLocalAppPreview()
      ? [deployed, 'https://raw.githubusercontent.com/reallakshman19/NWv-7/main/public/data/epaper_data.json']
      : [deployed];
}

function missingPaperSources(edition) {
  return Object.keys(PAPER_SOURCES).filter(id=>!edition?.sourceStatus?.[id]?.count);
}

function fillMissingPublishers(primary, fallback, route) {
  if (!fallback) return primary;
  const sources = { ...(primary?.sources || {}) };
  const sourceStatus = { ...(primary?.sourceStatus || {}) };
  for (const id of Object.keys(PAPER_SOURCES)) {
    const available = fallback.sourceStatus?.[id];
    if (!sourceStatus[id]?.count && available?.count) {
      sources[id] = fallback.sources[id];
      sourceStatus[id] = {
        ...available, route: route || available.route,
        ...(route === 'alternate-publisher' ? { detail: 'Publisher headlines recovered from the alternate publication.' } :
          route === 'sections' ? { detail: 'Matched publisher headlines from the current Sections feed.' } : {}),
      };
    } else if (!sourceStatus[id]) {
      sources[id] = [];
      sourceStatus[id] = available;
    }
  }
  const modes = new Set(Object.values(sourceStatus).filter(status=>status?.count).map(status=>status.route));
  return {
    sources, sourceStatus,
    lastUpdated: Math.max(0,...Object.values(sourceStatus).map(status=>status?.acquiredAt||0)),
    provenance: modes.size === 1 && modes.has('sections') ? 'current-sections-publisher-headlines'
      : modes.size === 1 && modes.has('publisher') ? primary?.provenance || fallback.provenance : 'publisher-mixed',
    publicationUrl: primary?.publicationUrl || fallback.publicationUrl || null,
  };
}

export async function fetchCurrentNewspaperPublication({ fetchImpl = fetch, now = Date.now(), coverMissing = false, onPartial } = {}) {
  let lastError, accepted;
  for (const [index,url] of newspaperPublicationUrls().entries()) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const finish=beginProviderAttempt({moduleId:'newspaper',providerId:'publication-'+index});
    try {
      const response = await fetchImpl(url, { cache: 'no-store', redirect: 'error', signal: controller.signal });
      if(!response.ok)finish(httpReceipt(response.status));
      const edition = { ...normalizeNewspaperEdition(await readPublishedSnapshot(response), now), publicationUrl:url };
      finish({outcome:'success',usable:true,producerTimestamp:edition.lastUpdated,metrics:{httpStatus:response.status}});
      if (!coverMissing) return edition;
      accepted = fillMissingPublishers(accepted, edition, index ? 'alternate-publisher' : null);
      if (missingPaperSources(accepted).length === 0) return accepted;
      onPartial?.(accepted);
    } catch (error) { finish(controller.signal.aborted?{outcome:'failed',usable:false,reasonCodes:['FEED-10']}:exceptionReceipt(error));lastError = error; } finally { clearTimeout(timer); }
  }
  if (accepted) return accepted;
  throw lastError || new Error('No verified newspaper publication.');
}

export function newspaperFromSections(snapshot, now = Date.now()) {
  const sources = Object.fromEntries(Object.keys(PAPER_SOURCES).map(id => [id, []]));
  for (const [page, items] of Object.entries(snapshot?.sections || {})) {
    if (!Array.isArray(items)) continue;
    for (const sourceId of Object.keys(sources)) {
      const articles = items.filter(item => isPublisherArticle(item, sourceId));
      if (articles.length) sources[sourceId].push({ page, articles });
    }
  }
  return normalizeNewspaperEdition({ sources, fetchedAt: snapshot?.fetchedAt,
    provenance: 'current-sections-publisher-headlines' }, now);
}

export async function fetchCurrentSectionsPaper() {
  return newspaperFromSections(await loadSectionsSnapshot());
}

function retainedNewspaper(previous, now) {
  if (!previous?.sources) return null;
  let retained = null;
  for (const id of Object.keys(PAPER_SOURCES)) {
    const prior = previous.sourceStatus?.[id];
    if (!prior?.count || !fresh(prior.acquiredAt,now)) continue;
    try {
      const checked = normalizeNewspaperEdition({
        fetchedAt: prior.acquiredAt, sources: { [id]: previous.sources[id] || [] },
      }, now);
      if (!checked.sourceStatus[id].count) continue;
      checked.sourceStatus[id] = {
        ...checked.sourceStatus[id], status: 'retained', route:'retained',
        detail: 'Showing previously verified headlines. This publisher could not be updated.',
      };
      retained = fillMissingPublishers(retained,checked,'retained');
    } catch { /* A missing or old publisher is never presented as recent. */ }
  }
  return retained;
}

// Aggregate actual publisher coverage, not synthetic envelope metadata.
export function newspaperEditionReceipt(edition){
 const rows=Object.keys(PAPER_SOURCES).map(id=>edition?.sourceStatus?.[id]);
 const available=rows.filter(row=>row?.count>0),fallback=available.some(row=>['sections','alternate-publisher'].includes(row.route)),retained=available.some(row=>row.route==='retained');
 const clocks=available.map(row=>newspaperTimestamp(row.acquiredAt));
 const producerTimestamp=clocks.length&&clocks.every(t=>t>0)?Math.min(...clocks):null;
 const coverage=available.length===rows.length?'full':available.length?'partial':'none';
 const reasons=coverage==='none'?['DATA-01']:coverage==='partial'?['DATA-06']:[];
 if(retained)reasons.push('REC-06');if(fallback)reasons.push('REC-05');
 return {outcome:coverage==='none'?'failed':coverage==='partial'||fallback||retained?'partial':'success',usable:available.length>0,coverage,producerTimestamp,delivery:retained?'retained':fallback?'fallback':available.length?'primary':'unknown',reasonCodes:reasons,metrics:{expectedCount:rows.length,successfulCount:available.length,failedCount:rows.length-available.length,outputCount:available.reduce((n,row)=>n+row.count,0)}};
}

export async function loadCurrentNewspaper({
  fetchPublication = options => fetchCurrentNewspaperPublication({ coverMissing:true, ...options }),
  fetchSections = fetchCurrentSectionsPaper,
  previous = null,
  onPartial,
  now = Date.now(),
} = {}) {
  const finish=beginOperation({moduleId:'newspaper',operation:'edition-output',stage:'acquisition'});
  let edition = null;
  try { edition = await fetchPublication({ onPartial }); } catch { /* Try the existing Sections path below. */ }
  if (missingPaperSources(edition).length) {
    try { edition = fillMissingPublishers(edition,await fetchSections(),'sections'); }
    catch { /* A failed fallback cannot erase another publisher. */ }
  }
  if (missingPaperSources(edition).length && previous) {
    edition = fillMissingPublishers(edition,retainedNewspaper(previous,now),'retained');
  }
  const rows=Object.keys(PAPER_SOURCES).map(id=>({id,status:edition?.sourceStatus?.[id]}));
  for(const {id,status} of rows){
    const publisher=beginOperation({moduleId:'newspaper',operation:'publisher-output',scopeId:id,stage:'render',traceId:finish.traceId,runId:finish.runId,parentSpanId:finish.spanId});
    const usable=!!status?.count,retained=status?.route==='retained',fallback=['sections','alternate-publisher'].includes(status?.route);
    publisher({outcome:usable?(retained||fallback?'partial':'success'):'failed',usable,producerTimestamp:status?.latestPublishedAt,delivery:retained?'retained':fallback?'fallback':usable?'primary':'unknown',reasonCodes:usable?(retained?['REC-06']:fallback?['REC-07']:[]):['DATA-01'],metrics:{outputCount:status?.count||0}});
  }
  finish(newspaperEditionReceipt(edition));
  if (!edition) throw new Error('No verified recent headlines from the configured publishers.');
  return linkResult(edition,finish);
}
