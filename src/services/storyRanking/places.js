// Where a story happened: names with map positions, reach, and what lies inside what.
import settings from './settings/places.json' with { type: 'json' };
import cities from './settings/places_cities.json' with { type: 'json' };
import { distanceKm } from '../offerPlaces.js';
import { trace } from './trace.js';

const FILE = { file: 'places.json', version: settings.version };
const fold = name => name.toLowerCase().replace(/[’']/g, "'").replace(/[.\s-]+/g, ' ').trim();

const index = new Map();
const byKey = new Map();
function register(place, names) {
  const keyed = { ...place, key: `${place.kind}:${fold(place.name)}:${place.country}:${place.state || ''}` };
  byKey.set(keyed.key, keyed);
  for (const name of names) {
    const key = fold(name);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push({ place: keyed, written: name });
  }
}
for (const { name, lat, lon, km, kind, country, state, aliases = [] } of settings.places) register({ name, lat, lon, km, kind, country, state: kind === 'state' ? name : state || '' }, [name, ...aliases]);
const blocked = new Set(settings.notPlaces.map(fold));
for (const [name, lat, lon, km, country, state] of cities.rows) {
  if (blocked.has(fold(name))) continue;
  register({ name, lat, lon, km, kind: 'city', country, state }, [name, ...(settings.cityAliases[name] || [])]);
}
// Bodies and people that stand for a place. They count only where the text names no place itself.
for (const { place: target, country, names } of settings.institutions) {
  const place = [...byKey.values()].find(row => row.name === target && row.country === country);
  if (!place) throw new Error(`places.json: institution place "${target}" (${country}) is not in the list`);
  for (const name of names) {
    const key = fold(name);
    if (!index.has(key)) index.set(key, []);
    if (!index.get(key).some(row => row.place === place)) index.get(key).push({ place, written: name, exact: true, institution: true });
  }
}
const LONGEST = Math.max(...[...index.keys()].map(key => key.split(' ').length));
const RANK = { country: 0, state: 1, area: 2, city: 3 };

// Ordinary words before or after a name that make it something else:
// "Chennai Super Kings", "Delhi High Court judge", "New York Times".
const notAfter = new RegExp(`^(?:${settings.notBefore.join('|')})\\b`, 'i');
const notBefore = new RegExp(`\\b(?:${settings.notAfter.join('|')})\\s*$`, 'i');
// "Centre" is India's government, but not in "Media Centre".
const centre = new RegExp(settings.centreNotAfter, 'i');

/** Every place named in a text, in order, longest name first. `near` prefers a country when a name exists twice. */
export function placesIn(text, { near = '' } = {}) {
  const words = [...String(text || '').matchAll(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}]*(?:[.'&-][\p{L}\p{M}\p{N}]+)*\.?/gu)].map(hit => ({ text: hit[0], at: hit.index }));
  const found = [];
  for (let start = 0; start < words.length; start += 1) {
    const capital = /^[\p{Lu}\p{Lo}]/u.test(words[start].text);
    let taken = 0;
    for (let size = Math.min(LONGEST, words.length - start); size > 0 && !taken; size -= 1) {
      const last = words[start + size - 1];
      const end = last.at + last.text.length;
      const raw = text.slice(words[start].at, end);
      if (/[,;:!?]/.test(raw)) continue;
      const candidates = index.get(fold(raw.replace(/'s$/i, ''))) || (raw.includes('-') && size === 1 ? index.get(fold(raw.split('-')[0])) : null);
      if (!candidates) continue;
      // Short forms must be written exactly: "UP" is a state, "Up" is not. "US" is a country, "Us" is not.
      const exact = candidates.filter(({ written, exact: asWritten }) => (capital || asWritten) && (!asWritten || raw.replace(/'s$/i, '').replace(/\.$/, '') === written) && (written.replace(/\W/g, '').length > 3 || raw.replace(/\.$/, '').replace(/'s$/, '') === written.replace(/\.$/, '') || raw === written));
      if (!exact.length) continue;
      taken = size;
      if (raw === 'Centre' && centre.test(text.slice(0, words[start].at))) break;
      if (notAfter.test(text.slice(end).trimStart()) || notBefore.test(text.slice(0, words[start].at))) break;
      found.push({ options: exact.map(({ place }) => place), text: raw, at: words[start].at, institution: exact.every(row => row.institution) });
    }
    if (taken > 1) start += taken - 1;
  }
  const named = found.flatMap(({ options }) => (options.length === 1 ? options : []));
  const countries = new Set([near, ...named.map(place => place.country)].filter(Boolean));
  const states = new Set(named.map(place => place.state).filter(Boolean));
  return found.map(({ options, text: written, at, institution }) => {
    const score = place => (states.has(place.state) && place.state ? 4 : 0) + (countries.has(place.country) ? 2 : 0) + (place.kind === 'area' ? 1 : 0) + place.km / 1000;
    return { place: [...options].sort((a, b) => score(b) - score(a))[0], text: written, at, institution };
  });
}

/** Does the reach of `outer` hold `inner`? */
export function holds(outer, inner) {
  if (outer.key === inner.key) return true;
  if (outer.kind === 'country') return inner.country === outer.country;
  if (inner.kind === 'country') return false;
  if (outer.country !== inner.country && outer.kind !== 'area') return false;
  if (outer.kind === 'state') return inner.state === outer.name;
  if (inner.kind === 'state') return false;
  return distanceKm(outer, inner) <= outer.km + settings.marginKm;
}
/** Could two reports that name these places be about one spot? */
export const placesFit = (a, b) => holds(a, b) || holds(b, a);
export const kmBetween = (a, b) => Math.round(distanceKm(a, b));
export const findPlaceByKey = key => byKey.get(key) || null;
export const namedPlace = (name, country = '') => (index.get(fold(name)) || []).map(row => row.place).find(place => !country || place.country === country) || null;

const real = list => (list.some(row => !row.institution) ? list.filter(row => !row.institution) : list);
/** The narrowest place wins: a town says more than its country. */
const narrowest = list => [...list].sort((a, b) => RANK[b.place.kind] - RANK[a.place.kind] || a.place.km - b.place.km || a.at - b.at)[0] || null;

const urlRules = settings.urlPlaces.map(({ path, place, country }) => ({ path: new RegExp(path, 'i'), place: namedPlace(place, country) }));

/** Where the story happened, with its evidence: headline first, then summary, then the publisher's own section. */
export function locateStory({ title, summary }, story = {}, { near = '' } = {}) {
  const allInTitle = placesIn(title, { near });
  const inTitle = real(allInTitle);
  // A report opens with its place: "Muscat: The ...".
  const dateline = /^([\p{Lu}][\p{L}' -]{2,24}?)(?:\s*\([^)]{2,20}\))?(?:\s*\[[^\]]{2,20}\])?\s*(?::|[-—–]{1,3}\s|,\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))/u.exec(summary || '');
  const inSummary = real(placesIn(summary, { near }));
  const lead = dateline ? placesIn(dateline[1], { near })[0] || null : null;
  const named = settings.sourcePlaces[story.source];
  const page = urlRules.find(({ path, place }) => place && path.test(story.url || ''));
  const rule = page || (named ? { place: namedPlace(...named) } : null);
  const main = narrowest(inTitle) || lead || narrowest(inSummary) || (rule ? { place: rule.place, text: 'publisher section' } : null);
  const from = inTitle.length ? 'headline' : lead ? 'dateline' : inSummary.length ? 'summary' : rule ? 'publisher section' : 'nothing';
  return {
    place: main?.place || null, from, title: inTitle.map(row => row.place), summary: inSummary.map(row => row.place), dateline: lead?.place || null, section: rule?.place || null,
    // Everything the headline points to, bodies and people included, and the publisher's own city page.
    pointers: allInTitle.map(row => row.place), written: allInTitle.map(({ place, text, at }) => ({ place, after: title.slice(at + text.length), before: title.slice(0, at) })), cityPage: page && !['country', 'state'].includes(page.place.kind) ? page.place : null,
    trace: [trace('place', FILE, main ? `${main.place.name}${main.place.state && main.place.kind !== 'state' ? `, ${main.place.state}` : ''}, ${main.place.country}` : 'no place named', main ? `"${main.text}" in the ${from}` : '')],
  };
}

export const PLACES_SETTINGS = FILE;
