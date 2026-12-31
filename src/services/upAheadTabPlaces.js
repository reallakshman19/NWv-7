import { DEFAULT_UPAHEAD_SETTINGS } from '../config/settings_upahead.js';
import { findPlace, isHomePlace } from './upAheadPlaces.js';
import { holidayOffice } from './holidayOffices.js';
import { offerCoverage } from './offerPlaces.js';

// Each tab follows the main cities unless it has a list of its own in
// `upAhead.tabs.<tab>`.
export const UP_AHEAD_TABS = {
  offers: { label: 'Offers', categories: ['shopping', 'airlines', 'offer', 'airline_offer'] },
  releases: { label: 'Releases', categories: ['movies'] },
  events: { label: 'Events', categories: ['events', 'event', 'sports'] },
  alerts: { label: 'Alerts', categories: ['alerts', 'alert', 'weather_alerts', 'weather_alert'] },
  holidays: { label: 'Holidays', categories: ['festivals'] },
  civics: { label: 'Civics', categories: ['civic'] },
};
const TAB_OF_CATEGORY = Object.fromEntries(Object.entries(UP_AHEAD_TABS)
  .flatMap(([tab, row]) => row.categories.map(category => [category, tab])));

const list = value => (Array.isArray(value) ? value : []).map(row => String(row || '').trim()).filter(Boolean);
const same = (a, b) => (findPlace(a)?.name || a).toLowerCase() === (findPlace(b)?.name || b).toLowerCase();
const unique = values => values.filter((value, i) => values.findIndex(other => same(other, value)) === i);

export function mainPlaces(upAhead) {
  const chosen = unique(list(upAhead?.locations));
  return chosen.length ? chosen : [...DEFAULT_UPAHEAD_SETTINGS.locations];
}

/** The tab's own cities, or null while it follows the main ones. */
export function ownPlaces(upAhead, tab) {
  const own = unique(list(upAhead?.tabs?.[tab]));
  return own.length ? own : null;
}

export function tabPlaces(upAhead, tab) {
  return ownPlaces(upAhead, tab) || mainPlaces(upAhead);
}

export function categoryPlaces(upAhead, category) {
  return tabPlaces(upAhead, TAB_OF_CATEGORY[category]);
}

/** Every city that any tab needs data for. */
export function allPlaces(upAhead) {
  return unique([...mainPlaces(upAhead), ...Object.keys(UP_AHEAD_TABS).flatMap(tab => ownPlaces(upAhead, tab) || [])]);
}

/** New settings after a choice. `tab` null edits the main cities; `places` null follows them again. */
export function withPlaces(upAhead, tab, places) {
  if (!tab) return places?.length ? { ...upAhead, locations: unique(places) } : upAhead;
  const { [tab]: _previous, ...tabs } = upAhead?.tabs || {};
  return { ...upAhead, tabs: places?.length ? { ...tabs, [tab]: unique(places) } : tabs };
}

export function togglePlace(places, name) {
  return places.some(value => same(value, name)) ? places.filter(value => !same(value, name)) : [...places, name];
}

const COVERAGE = { full: 'Full', basic: 'Basic', none: 'No local source yet' };
export function placeCoverage(tab, name) {
  const place = findPlace(name);
  if (tab === 'offers') return offerCoverage(name) || COVERAGE.none;
  if (!place) return COVERAGE.none;
  if (tab === 'holidays') return place.state === 'Tamil Nadu' || place.country === 'Oman' ? COVERAGE.full
    : holidayOffice(place) ? 'Bank holidays' : 'No calendar yet';
  if (tab === 'releases') return place.country === 'India' ? 'All India releases' : COVERAGE.none;
  return COVERAGE[place.coverage] || COVERAGE.none;
}

/** The combined file serves the home cities; other choices need the per-city files. */
export function needsPlaceFiles(upAhead) {
  return allPlaces(upAhead).some(name => findPlace(name) && !isHomePlace(name));
}
