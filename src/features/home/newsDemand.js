import { normalizeHomeMode } from './homeSettings.js';
// Other routes retain the established application consumer behavior. Following
// subscriptions retain background acquisition even when the alternative home is open.
export function needsGlobalSections(path, settings) {
  return path !== '/' || normalizeHomeMode(settings?.uiMode)==='classic' ||
    (Array.isArray(settings?.followedTopics) && settings.followedTopics.length>0);
}
