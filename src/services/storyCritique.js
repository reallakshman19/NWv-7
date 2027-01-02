import { findAttributedViews } from './storyViewEvidence.js';
import { explicitWireOrigin, independentReportingOrigins, publicationTime, reportingOrigin, sameBreakingEvent } from './breakingNewsIntelligence.js';
import { critiqueUsesSharedAngles, critiqueViews } from './storyAngles/critique.js';
import { newsUrl } from './newsStoryIdentity.js';
import { sanitizeHtmlText } from '../utils/htmlText.js';

const MAX_CANDIDATES = 32;
const MAX_REPORTS = 6;
const SOURCE_TEXT_WORDS = 22;
const text = (value, maxLength) => sanitizeHtmlText(value, { maxLength });
const reportType = title => /^(?:correction|clarification)\s*[:|–—-]/i.test(title) ? 'Publisher correction'
  : /^(?:opinion|editorial|analysis|commentary)\s*[:|–—-]/i.test(title) ? 'Publisher-labeled opinion or analysis'
  : 'Reported coverage';

export function sourceLink(row) {
  try {
    const url = new URL(row?.url || row?.link || '');
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
      ? url.href : '';
  } catch { return ''; }
}

function passage(row, title) {
  const summary = text(row?.summary || row?.description || row?.excerpt, 420);
  if (!summary || summary.toLowerCase() === title.toLowerCase()) return '';
  const words = summary.split(/\s+/);
  return words.length <= SOURCE_TEXT_WORDS ? summary : words.slice(0, SOURCE_TEXT_WORDS).join(' ') + '…';
}

function project(row) {
  const url = sourceLink(row);
  const title = text(row?.title || row?.headline, 200);
  if (!url || !title) return null;
  return {
    url, title,
    source: text(row?.source || row?.sourceGroup, 90) || new URL(url).hostname,
    publishedAt: publicationTime(row?.publishedAt) || null,
    type: reportType(title),
    excerpt: passage(row, title),
    wire: explicitWireOrigin(row),
    origin: reportingOrigin(row),
  };
}

/** `section`: where the critique shows. Only the sections in storyAngles/settings/consumers.json read the shared angles, once they are switched on. */
export function buildStoryCritique(story, { section = '', shared = critiqueUsesSharedAngles(section) } = {}) {
  if (!story || /^(withdrawn|retracted|removed)$/i.test(String(story.status || ''))) return null;
  const original = project(story);
  const primaryKey = newsUrl(story);
  const seen = new Set(primaryKey ? [primaryKey] : []);
  const members = Array.isArray(story.newsEvidenceRows) ? story.newsEvidenceRows.slice(0, MAX_CANDIDATES) : [];
  const chosen = [];
  const onRecord = original ? [story] : [];
  const views = [];
  const seenViews = new Set();
  const recordViews = (row, article, baseline) => {
    if (!article || views.length >= MAX_REPORTS) return;
    for (const view of findAttributedViews(row, article, baseline)) {
      if (seenViews.has(view.key)) continue;
      seenViews.add(view.key);
      views.push(view);
      if (views.length >= MAX_REPORTS) break;
    }
  };
  recordViews(story, original);
  const primary = original && text(story.summary || story.description || story.excerpt, 600);
  let repeated = 0;
  for (const item of members) {
    const key = newsUrl(item);
    // Allow the exact article to stay primary, but never treat it as a second report.
    if (!key || seen.has(key) || !publicationTime(story.publishedAt) || !publicationTime(item?.publishedAt) ||
      !sameBreakingEvent(story, item) || /^(withdrawn|retracted|removed)$/i.test(String(item?.status || ''))) continue;
    const article = project(item);
    if (!article) continue;
    seen.add(key);
    recordViews(item, article, primary);
    const hasSameWire = article.wire && [original, ...chosen].some(other => other?.wire === article.wire);
    const duplicateCopy = article.origin && onRecord.some(prior => {
      const priorOrigin = reportingOrigin(prior);
      return priorOrigin && priorOrigin !== article.origin &&
        independentReportingOrigins([prior, item]).length < 2;
    });
    if (article.type === 'Reported coverage' && (hasSameWire || duplicateCopy)) {
      repeated++;
      continue;
    }
    onRecord.push(item);
    chosen.push(article);
  }
  return { original, furtherReports: chosen, repeated, views: shared ? critiqueViews(story) : views, linkedSourceCount: independentReportingOrigins(onRecord).length };
}
