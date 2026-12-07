import { normalizeTimelineSettings } from '../homeSettings.js';
export function buildTimeline(rows, preferences, now = Date.now()) {
  const { hours, limit } = normalizeTimelineSettings(preferences);
  const cutoff = now - hours * 3600000;
  return rows.filter(row => row.publishedAt == null || row.publishedAt >= cutoff)
    .sort((a,b) => (b.publishedAt || 0) - (a.publishedAt || 0) || a.key.localeCompare(b.key))
    .slice(0, limit);
}
