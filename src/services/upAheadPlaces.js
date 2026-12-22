import places from '../config/upAheadPlaces.json' with { type: 'json' };

const normalize = value => String(value || '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
const offsets = Object.fromEntries(places.countries.map(row => [row.name, row.offsetMinutes]));
const lookup = new Map();
const add = (names, place) => { for (const name of names.map(normalize)) if (!lookup.has(name)) lookup.set(name, place); };
// Cities first: "Delhi" and "Chandigarh" are better known as cities.
for (const row of places.cities) {
  add([row.key, row.name, ...row.aliases], { kind: 'city', key: row.key, name: row.name, state: row.state, country: row.country, coverage: row.coverage });
}
for (const row of places.states) add([row.name, row.code, ...row.aliases], { kind: 'state', key: row.code, name: row.name, state: row.name, country: row.country });
for (const row of places.countries) add([row.name, row.code, ...row.aliases], { kind: 'country', key: row.code, name: row.name, country: row.country || row.name });

// Longest first, so "Navi Mumbai" is not read as "Mumbai". Two-letter codes are
// field values, never words in a headline.
const NAMES = new RegExp(`\\b(?:${[...lookup.keys()].filter(name => name.length > 2 && lookup.get(name).kind !== 'country')
  .sort((a, b) => b.length - a.length).map(name => name.replace(/ /g, '[\\s-]+')).join('|')})\\b`, 'gi');

export const UP_AHEAD_CITIES = places.cities;

export function findPlace(value) {
  return lookup.get(normalize(value)) || null;
}

/** Cities and states named in a text, in order, each once. */
export function placesNamedIn(text) {
  return [...new Set([...String(text || '').matchAll(NAMES)].map(match => findPlace(match[0])))];
}

const HOME = new Set(places.cities.filter(row => row.home).map(row => row.key));
export function isHomePlace(value) {
  return HOME.has(findPlace(value)?.key);
}

export function placeOffsetMinutes(place) {
  return place ? offsets[place.country] : undefined;
}
