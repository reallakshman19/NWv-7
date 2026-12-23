import { upAheadTimeMs } from './upAheadLifecycle.js';
import { findPlace } from './upAheadPlaces.js';
import { UP_AHEAD_TABS, tabPlaces } from './upAheadTabPlaces.js';

const MAX_AGE = 12 * 3_600_000;
const STATUS_AGE = 3 * 3_600_000;
const SOURCE_URLS = {
  'chennai-calendar': 'https://chennai2go.in/this-week',
  'oman-calendar': 'https://experienceoman.om/events',
  'imd-nowcast': 'https://mausam.imd.gov.in/chennai/mcdata/nowcast.pdf',
  'tneb-shutdowns': 'https://tneb.tnebnet.org/cpro/today.html',
  'lamakaan-calendar': 'https://lamakaan.com/index.php/upcoming-events/',
  'delhi-traffic': 'https://traffic.delhipolice.gov.in/en',
  'ndma-sachet': 'https://sachet.ndma.gov.in/',
  'oman-warnings': 'https://met.caa.gov.om/en/warnings/',
};

const recent = (value, now, limit = MAX_AGE) => {
  const time = upAheadTimeMs(value);
  return time > 0 && now >= time && now - time <= limit;
};

export function getUpAheadLocalCoverage({ data, categories = [], locations = ['Chennai', 'Muscat'], settings = {}, now = Date.now() } = {}) {
  const enabled = categories.filter(category => settings.categories?.[category] !== false);
  const acquisition = data?.acquisitionSummary || {};
  const cities = locations.map(city => {
    let attempted = 0, succeeded = 0, failed = 0, unknown = 0;
    for (const category of enabled) {
      const row = acquisition.byCategory?.[category];
      const counts = row?.byLocation?.[findPlace(city)?.name || city];
      // A successful Chennai feed does not certify coverage in Muscat. Legacy
      // category-only summaries remain unverified for city-level empty claims.
      if (!counts || !recent(counts.checkedAt || row.checkedAt || acquisition.checkedAt, now)) {
        unknown += 1;
        continue;
      }
      attempted += Number(counts.attemptedSources || 0);
      succeeded += Number(counts.successfulSources || 0);
      failed += Number(counts.failedSources || 0);
    }
    const status = !enabled.length ? 'disabled' : !succeeded ? (failed ? 'unavailable' : 'unknown')
      : failed || unknown ? 'partial' : 'checked';
    return { city, status, attempted, succeeded, failed };
  });
  const bulletins = Object.entries(data?.sourceStatuses || {}).flatMap(([id, row]) => {
    if (!SOURCE_URLS[id] || !locations.some(city => (row?.city ? (findPlace(city)?.name || city) === row.city : findPlace(city)?.country === 'India')) || !enabled.includes(row.category)) return [];
    const validUntil = upAheadTimeMs(row.validUntil);
    const fresh = recent(row.checkedAt, now, STATUS_AGE) && (!validUntil || now < validUntil);
    return [{ id, city: row.city || 'India', source: row.source, url: SOURCE_URLS[id],
      checkedAt: upAheadTimeMs(row.checkedAt), issuedAt: upAheadTimeMs(row.issuedAt), validUntil,
      status: !fresh ? 'stale' : row.ok ? row.status : 'unavailable',
      message: !fresh ? 'The last source check has expired; current coverage is unverified.'
        : row.ok ? String(row.message || 'Source checked.') : String(row.message || 'Source could not be verified.'),
    }];
  });
  return { cities, bulletins, enabled: enabled.length > 0 };
}

const GENERAL_NOTE = 'Some sources could not be checked; coverage is incomplete.';
const KIND = { shopping: 'offer', airlines: 'fare', movies: 'release', events: 'event', sports: 'sports',
  alerts: 'alert', weather_alerts: 'weather', civic: 'civic' };
const andList = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/**
 * Names the failed sources that matter for the places and categories this
 * person follows, or null when none of them failed. A failure elsewhere, such
 * as a Chennai source for someone who only follows Muscat, is not mentioned.
 */
export function getUpAheadCoverageNote(acquisition, sourceStatuses, upAhead) {
  if (acquisition?.status !== 'partial') return null;
  if (acquisition.placesUnavailable || !acquisition.byCategory) return GENERAL_NOTE;
  const failed = new Map();
  const add = (place, label) => failed.set(place, (failed.get(place) || new Set()).add(label));
  for (const [tab, { categories }] of Object.entries(UP_AHEAD_TABS)) {
    const places = tabPlaces(upAhead, tab).map(findPlace).filter(Boolean);
    const areas = new Set(places.flatMap(place => [place.name, place.state, place.country].filter(Boolean)));
    for (const category of categories) {
      const row = acquisition.byCategory[category];
      if (!row || upAhead?.categories?.[category] === false) continue;
      const named = Object.values(sourceStatuses || {})
        .filter(source => source?.category === category && source.ok === false && areas.has(source.city || 'India'));
      for (const source of named) add(source.city || 'India', `${source.source} (${KIND[category] || category})`);
      if (!row.byLocation) {
        // Without places in the evidence, a failure may concern anyone.
        if (row.failedSources && !named.length) return GENERAL_NOTE;
        continue;
      }
      for (const area of areas) {
        const count = key => Number(row.byLocation[key]?.failedSources || 0);
        const failures = count(area) + count(`online-${area.toLowerCase()}`);
        if (failures > named.filter(source => (source.city || 'India') === area).length) add(area, `some ${KIND[category] || category} searches`);
      }
    }
  }
  const parts = [...failed].map(([place, labels]) => `${andList([...labels])} for ${place}`);
  if (acquisition.missingPlaces?.length) parts.unshift(`the saved list for ${andList(acquisition.missingPlaces)}`);
  return parts.length ? `Could not check ${parts.join('; ')}.` : null;
}
