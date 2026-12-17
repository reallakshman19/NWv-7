import { newsUrl } from './newsStoryIdentity.js';

const value = v => typeof v === 'string' ? v.trim() : Number.isFinite(v) ? String(v) : '';
const scope = row => [row.contentHash, row.sourceVersionId, row.eventOccurrenceId, row.incidentId, row.eventDate].map(value);

export function buzzArticleIdentity(row) {
  const url = newsUrl(row);
  const id = value(row?.id);
  return url ? JSON.stringify(['article', url, ...scope(row)])
    : id ? JSON.stringify(['legacy', value(row?.source), id, ...scope(row)]) : '';
}
export const buzzArticleRenderKey = (row, index) => buzzArticleIdentity(row) || 'unknown:' + index;

// Exact article overlap, not same-event clustering. Prefer canonical URLs to
// generated IDs, which can both collide and vary between Buzz input adapters.
export function distinctBuzzArticles(rows) {
  const seen = new Set();
  return (Array.isArray(rows) ? rows : []).filter(row => {
    if (!row || typeof row !== 'object') return false;
    const key = buzzArticleIdentity(row);
    // Rows lacking identity stay separate rather than guessing from headlines.
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
