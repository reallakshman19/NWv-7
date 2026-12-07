import { normalizeNewspaperHomeSettings } from '../homeSettings.js';
function score(row) {
  const value = row.impactScore ?? row.score ?? row.rankingScore;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
export function composeNewspaper(rows, preferences, now = Date.now()) {
  const settings = normalizeNewspaperHomeSettings(preferences);
  const candidates = rows.filter(row => row.publishedAt == null || now - row.publishedAt <= 36 * 3600000)
    .sort((a,b) => score(b) - score(a) || (b.publishedAt || 0) - (a.publishedAt || 0) || a.key.localeCompare(b.key));
  const leadEnd = settings.headlinesCount + settings.leadsCount;
  return { headlines: candidates.slice(0, settings.headlinesCount), leads: candidates.slice(settings.headlinesCount, leadEnd), briefs: candidates.slice(leadEnd, leadEnd + settings.briefsCount), enableImages: settings.enableImages };
}
