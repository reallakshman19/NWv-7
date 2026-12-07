export const HOME_MODES = Object.freeze(['classic', 'timeline', 'newspaper']);
export const DEFAULT_TIMELINE_SETTINGS = Object.freeze({ hours: 24, limit: 100 });
export const normalizeHomeMode = value => HOME_MODES.includes(value) ? value : 'classic';
function integer(value, min, max, fallback) {
  return Number.isInteger(value) ? Math.max(min, Math.min(max, value)) : fallback;
}
export function normalizeTimelineSettings(value) {
  return { hours: integer(value?.hours, 1, 168, 24), limit: integer(value?.limit, 1, 500, 100) };
}
export function normalizeNewspaperHomeSettings(value) {
  return {
    enableImages: value?.enableImages !== false,
    headlinesCount: integer(value?.headlinesCount, 1, 100, 3),
    leadsCount: integer(value?.leadsCount, 1, 100, 6),
    briefsCount: integer(value?.briefsCount, 1, 100, 12),
  };
}
