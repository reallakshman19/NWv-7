import registry from '../config/airlines.json' with { type: 'json' };
import handChecked from '../config/airlineOffers.json' with { type: 'json' };
import { endOfDay, offerEnd } from '../utils/offerText.js';
import { servesOfferPlaces } from './offerPlaces.js';

const DAY = 86400000;
const UNDATED_DAYS = 30;
const INDIA_MINUTES = 330;
export const AIRLINES = registry.airlines;
export const AIRLINE_GROUPS = { india: 'Indian airlines', gulf: 'Gulf airlines', international: 'Other airlines from your cities' };
const byId = new Map(AIRLINES.map(row => [row.id, row]));
export const findAirline = id => byId.get(id) || null;

// Longest name first, so "Air India Express" is not also "Air India".
const NAMES = AIRLINES.flatMap(row => (row.match ? [[row.match, '', row.id]]
  : [row.name, ...row.aliases || []].map(name => [name.replace(/ /g, '\\s+'), 'i', row.id])))
  .sort((a, b) => b[0].length - a[0].length).map(([words, flags, id]) => [new RegExp(`\\b${words}\\b`, `g${flags}`), id]);

/** The airlines a text names. */
export function airlinesNamedIn(value) {
  let text = String(value || '').replace(/united arab emirates/gi, ' ');
  const found = [];
  for (const [name, id] of NAMES) {
    const left = text.replace(name, ' ');
    if (left !== text && !found.includes(id)) found.push(id);
    text = left;
  }
  return found;
}

export function airlinesFor(locations) {
  return AIRLINES.filter(row => servesOfferPlaces(row.cities, locations));
}

const suspendedNow = (row, now) => Boolean(row?.suspended) && now < endOfDay(row.suspended.until, INDIA_MINUTES);
const day = key => new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** What to know before booking an airline that has stopped flying, or null. */
export function suspensionNote(row, now) {
  if (!row?.suspended) return null;
  return suspendedNow(row, now)
    ? `Scheduled flights are suspended until ${day(row.suspended.until)} (checked ${day(row.suspended.checkedOn)}).`
    : `Flights were suspended until ${day(row.suspended.until)}. Check that they have restarted before you book.`;
}

// A day sale belongs to its day. Search results bring old headlines back.
const NAMED_DAYS = [[/\brepublic day\b/i, 1, 26], [/\bindependence day\b/i, 8, 15], [/\bvalentine/i, 2, 14]];
const NAMED_DAY_WINDOW = 40 * DAY;
function outOfSeason(text, now) {
  return NAMED_DAYS.some(([words, month, date]) => words.test(text) && [-1, 0, 1]
    .every(add => Math.abs(Date.UTC(new Date(now).getUTCFullYear() + add, month - 1, date) - now) > NAMED_DAY_WINDOW));
}

// The headline says whose sale it is; the summary often names rivals.
export function saleAirlines(item) {
  const inTitle = airlinesNamedIn(item?.title);
  return inTitle.length ? inTitle : airlinesNamedIn(item?.description || item?.summary);
}

/** Whether a reported fare sale can still be used from the chosen cities. */
export function isUsableFareSale(item, locations, now) {
  const text = `${item?.title || ''}. ${item?.description || item?.summary || ''}`;
  if (outOfSeason(text, now)) return false;
  const end = offerEnd(text, Number(item?.publishedAt) || now, INDIA_MINUTES);
  if (end && end.endsAt <= now) return false;
  const named = saleAirlines(item).map(findAirline);
  return !named.length || named.some(row => !suspendedNow(row, now) && servesOfferPlaces(row.cities, locations));
}

const localDay = (time, offsetMinutes) => new Date(time + offsetMinutes * 60000).toISOString().slice(0, 10);

/** Offers read on the airline's own page, by the collector or by hand, still open and useful from the chosen cities. */
export function airlineOffers(locations, now, read = [], byHand = handChecked.offers) {
  // The collector's reading of a page is newer than a check by hand.
  const pages = new Set(read.map(row => row.url));
  return [...read, ...byHand.filter(row => !pages.has(row.url))].map(row => ({ ...row, airline: findAirline(row.airline),
    checkedOn: row.checkedOn || localDay(row.checkedAt, row.offsetMinutes),
    checkedAt: row.checkedAt || Date.parse(`${row.checkedOn}T00:00:00Z`),
    endsAt: row.bookBy ? endOfDay(row.bookBy, row.offsetMinutes) : endOfDay(row.checkedOn, row.offsetMinutes) + UNDATED_DAYS * DAY }))
    .filter(row => row.airline && row.endsAt > now && !suspendedNow(row.airline, now) && servesOfferPlaces(row.airline.cities, locations))
    .sort((a, b) => Boolean(b.bookBy) - Boolean(a.bookBy) || a.endsAt - b.endsAt);
}

export function airlineOfferPlannerItem(row) {
  return { id: `airline-offer-${row.id}`, title: `${row.airline.name}: ${row.title}`, category: 'airlines', type: 'offer', isOffer: true,
    description: `${row.benefit}. ${row.terms} ${row.bookBy ? `Book by ${day(row.bookBy)}.` : 'No end date given.'} Checked ${day(row.checkedOn)}.`,
    link: row.url, url: row.url, source: row.airline.name, sourceMode: 'snapshot', eventDateKey: null, datePrecision: 'unknown',
    dateConfidence: 'unknown', observedAt: row.checkedAt, expiryAt: row.endsAt, offerChannel: 'online' };
}
export { day as offerDay };
