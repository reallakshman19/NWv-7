import areas from '../config/offerAreas.json' with { type: 'json' };
import { servesPlaces } from './upAheadLocation.js';
import { findPlace } from './upAheadPlaces.js';

const fold = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const NEAR_KM = 6;

/** Cities that only the Offers tab knows. */
export const EXTRA_OFFER_CITIES = areas.cities.filter(row => row.extra);
const extraCity = name => EXTRA_OFFER_CITIES.find(row => [row.city, ...row.aliases].some(value => fold(value) === fold(name)));

/** `servesPlaces`, plus "UAE" for the extra cities. */
export function servesOfferPlaces(cities, locations) {
  return servesPlaces(cities, locations) || cities.includes('UAE') && locations.some(extraCity);
}

function chosenCities(locations) {
  return areas.cities.filter(row => (row.extra ? locations.some(name => extraCity(name) === row) : servesPlaces([row.city], locations)));
}

export function offerCoverage(name) {
  if (extraCity(name)) return extraCity(name).malls.length ? 'Airlines and mall links' : 'Airlines only';
  const place = findPlace(name);
  if (place?.country === 'Oman') return 'Online and in store';
  if (place?.country !== 'India') return null;
  return chosenCities([name]).some(row => row.malls.length) ? 'Online, mall links' : 'Online only';
}

const allAreas = locations => chosenCities(locations).flatMap(row => row.areas.map(area => ({ ...area, city: row.city })));
export const offerAreaNames = locations => allAreas(locations).map(area => area.name);

/** Every area that a name or postal code can mean. Muscat's 133 covers two areas, so it gives both. */
export function findAreas(query, locations) {
  const words = fold(query);
  if (!words) return [];
  const list = allAreas(locations);
  if (/^\d+$/.test(words)) return list.filter(area => area.pins.includes(words));
  const names = area => [area.name, ...area.name.split('/'), ...area.aliases].map(fold);
  const exact = list.filter(area => names(area).includes(words));
  // Whole words only: "Kotipalli" is not Koti.
  return exact.length || words.length < 3 ? exact : list.filter(area => names(area).some(name => ` ${name}`.includes(` ${words}`)));
}

const RADIANS = Math.PI / 180;
export function distanceKm(a, b) {
  const h = Math.sin((b.lat - a.lat) * RADIANS / 2) ** 2
    + Math.cos(a.lat * RADIANS) * Math.cos(b.lat * RADIANS) * Math.sin((b.lon - a.lon) * RADIANS / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** The malls of the chosen cities, closest first when an area is given. */
export function offerMalls(locations, query = '') {
  const from = findAreas(query, locations);
  return chosenCities(locations).flatMap(row => row.malls.map(mall => {
    const area = row.areas.find(value => value.id === mall.area);
    const here = from.filter(value => value.city === row.city);
    const km = area && here.length ? Math.min(...here.map(value => distanceKm(value, area))) : Infinity;
    return { ...mall, city: row.city, areaName: area?.name || null, km, near: km === 0 ? 'In this area' : km <= NEAR_KM ? 'Nearby' : null };
  })).sort((a, b) => (a.km === b.km ? 0 : a.km - b.km));
}
