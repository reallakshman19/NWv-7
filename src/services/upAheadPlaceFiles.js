import { publicationUrls } from '../utils/publicationUrls.js';
import { findPlace } from './upAheadPlaces.js';
import { upAheadTimeMs } from './upAheadLifecycle.js';

const TIMEOUT_MS = 6000;
const slug = value => String(value).toLowerCase().replace(/[_\s]+/g, '-');

async function readJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-cache', signal: controller.signal });
    if (!response.ok) throw new Error(`Snapshot HTTP ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timer); }
}

/** File ids for a set of cities: each city plus its country. */
export function placeFileIds(locations) {
  const places = locations.map(findPlace).filter(Boolean);
  return [...new Set([...places.map(place => slug(place.country)), ...places.filter(place => place.kind === 'city').map(place => slug(place.key))])];
}

/**
 * Loads only the chosen cities and joins them into one snapshot of the usual
 * shape. A missing city leaves the others usable and is reported; a missing
 * manifest or country file throws, so the caller can use the combined file.
 */
export async function fetchPlaceFiles(locations) {
  const errors = [];
  for (const manifestUrl of publicationUrls('data/up_ahead/manifest.json')) {
    try {
      const manifest = await readJson(manifestUrl);
      if (manifest?.schemaVersion !== 1 || !Array.isArray(manifest.places)) throw new Error('Unsupported place manifest');
      const wanted = placeFileIds(locations).map(id => manifest.places.find(row => row.id === id) || { id });
      const files = await Promise.all(wanted.map(async row => {
        try {
          const file = await readJson(manifestUrl.replace(/manifest\.json$/, `${row.id}.json`));
          if (file?.place !== row.id || !Array.isArray(file.items)) throw new Error('Wrong place file');
          return { row, file };
        } catch (error) {
          if (row.kind !== 'city') throw error;
          return { row, error };
        }
      }));
      const loaded = files.filter(entry => entry.file).map(entry => entry.file);
      const missing = files.filter(entry => entry.error).map(entry => entry.row.name || entry.row.id);
      const join = key => loaded.flatMap(file => file[key] || []);
      const once = items => [...new Map(items.map(item => [`${item.category}:${item.id}`, item])).values()];
      const summary = manifest.acquisitionSummary || {};
      return {
        schemaVersion: 1, fetchedAt: upAheadTimeMs(manifest.fetchedAt), sourceMode: 'snapshot', snapshotUrl: manifestUrl,
        items: once(join('items')), pendingItems: once(join('pendingItems')),
        retiredOccurrences: join('retiredOccurrences'), retiredRevisions: join('retiredRevisions'),
        sourceStatuses: manifest.sourceStatuses || {}, missingPlaces: missing,
        acquisitionSummary: missing.length ? { ...summary, status: 'partial', missingPlaces: missing } : summary,
      };
    } catch (error) { errors.push(error?.message || String(error)); }
  }
  throw new Error(errors.join('; ') || 'Place files unavailable');
}
