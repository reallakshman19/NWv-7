import { publicDataUrl } from '../../data/fetchClient.js';
import { isAllowedMarketSourceUrl, mayPerformSourceAction } from '../../market/registry/sourceRegistry.js';
import { boundedMarketJson } from '../../services/marketJsonRequest.js';

/** Plain request: no cookies, no referrer, no redirects to another site. */
const plainFetch = (url, options) => fetch(url, {
  ...options, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
});

/** Only sources in the app's list, at their own addresses. */
function mustBeAllowed(sourceId, url) {
  if (!mayPerformSourceAction(sourceId, 'BROWSER_FETCH') || !isAllowedMarketSourceUrl(sourceId, url)) {
    throw new Error('is not on the list of allowed sources');
  }
}

export async function getJson(sourceId, url, signal, maxBytes = 512 * 1024) {
  mustBeAllowed(sourceId, url);
  return boundedMarketJson(url, { signal, maxBytes, timeoutMs: 20_000, fetchImpl: plainFetch });
}

/** A file this app publishes next to its own pages. */
export const getOwnJson = async (path, signal, maxBytes = 512 * 1024) =>
  boundedMarketJson(publicDataUrl(path), { signal, maxBytes, timeoutMs: 20_000, fetchImpl: (url, options) => fetch(url, { ...options, cache: 'no-cache' }) });

export async function getText(sourceId, url, signal, maxBytes = 128 * 1024) {
  mustBeAllowed(sourceId, url);
  const response = await plainFetch(url, { signal });
  if (!response.ok) throw Object.assign(new Error('Source returned HTTP ' + response.status), { status: response.status });
  const text = await response.text();
  if (text.length > maxBytes) throw new Error('Source response is too large');
  return text;
}

export const isIsoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(Date.parse(value)).toISOString().slice(0, 10) === value;
export const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
export const utcDate = now => new Date(now).toISOString().slice(0, 10);
export const daysBefore = (now, days) => utcDate(now - days * 86_400_000);
