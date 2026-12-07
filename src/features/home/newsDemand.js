import { normalizeHomeMode } from './homeSettings.js';
// Every non-home route has the same existing global Sections demand.
export const homeRouteScope=pathname=>pathname==='/'?'/':'/non-home';
// Other routes retain the established application consumer behavior. Following
// subscriptions retain background acquisition even when the alternative home is open.
export function needsGlobalSections(path, settings) {
  return path !== '/' || normalizeHomeMode(settings?.uiMode)==='classic' ||
    (Array.isArray(settings?.followedTopics) && settings.followedTopics.length>0);
}
