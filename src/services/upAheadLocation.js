import { findPlace, placesNamedIn } from './upAheadPlaces.js';

// Acquisition scopes, not physical places.
const SCOPES = new Set(['global', 'online', 'national', 'worldwide']);
const clean = value => String(value || '').toLowerCase().trim();

/** The city an item is explicitly filed under: a known key, or the raw name. */
export function upAheadCityLocation(item) {
  for (const value of [item?.city, item?.locationCanonical, item?.region]) {
    const name = clean(value);
    if (!name || SCOPES.has(name)) continue;
    const place = findPlace(name);
    if (!place) return name;
    if (place.kind === 'city') return place.key;
  }
  return '';
}

/** The state or country an item is filed under when it has no city. */
export function upAheadRegionPlace(item) {
  return [item?.city, item?.region, item?.locationCanonical].map(findPlace).find(place => place && place.kind !== 'city') || null;
}

// Publishers such as "Kerala TV" or "Deccan Herald Bengaluru" say nothing about
// where an event is.
function itemText(item) {
  const text = `${item?.title || ''} ${item?.description || item?.summary || ''}`;
  return item?.source ? text.replaceAll(item.source, ' ') : text;
}

// A state covers its cities and a country covers its states.
function covers(area, place) {
  if (!place) return false;
  if (area.kind === 'city') return place.key === area.key && place.kind === 'city';
  if (area.kind === 'state') return place.state === area.name;
  return place.country === area.name;
}
const touches = (area, chosen) => chosen.some(place => covers(area, place) || covers(place, area));

function chosenPlaces(locations) {
  return locations.filter(value => clean(value)).map(value => findPlace(value) || { kind: 'city', key: clean(value) });
}

export function matchesUpAheadLocationText(item, locations) {
  const chosen = chosenPlaces(locations);
  return placesNamedIn(itemText(item)).some(place => place.kind === 'city' && touches(place, chosen));
}

/**
 * City items show for that city, state items for cities in the state, and
 * national items for the whole country.
 */
export function matchesUpAheadLocation(item, locations = [], { allowUnknown = true, readText = true } = {}) {
  const chosen = chosenPlaces(locations);
  if (!chosen.length) return true;
  const city = upAheadCityLocation(item);
  if (city) return touches(findPlace(city) || { kind: 'city', key: city }, chosen);
  const named = readText ? placesNamedIn(itemText(item)) : [];
  const cities = named.filter(place => place.kind === 'city');
  if (cities.length) return cities.some(place => touches(place, chosen));
  const states = named.filter(place => place.kind === 'state');
  if (states.length) return states.some(place => touches(place, chosen));
  const region = upAheadRegionPlace(item);
  return region ? touches(region, chosen) : allowUnknown;
}

/** Whether a shop serving `cities` (a city, or a whole country) serves any chosen place. */
export function servesPlaces(cities, locations) {
  return cities.some(city => matchesUpAheadLocation({ city }, locations));
}

/** Films open nationwide. A place in the headline is a title or a publisher. */
export function isReleaseNearby(item, locations) {
  const country = findPlace(item?.region)?.country || null;
  return matchesUpAheadLocation({ region: country }, locations, { readText: false });
}
