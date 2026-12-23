import {
  LOCAL_HOLIDAYS, HOLIDAY_SOURCES, HOLIDAY_CALENDAR_VERSION, HOLIDAY_CALENDAR_CHECKED_AT,
} from '../data/holidays/localHolidays2026_2027.js';
import rbi from '../data/holidays/rbiHolidays.json' with { type: 'json' };
import { findPlace } from '../services/upAheadPlaces.js';
import { hasOwnOffice, holidayOffice } from './holidayOffices.js';

const LOCATION_OFFSETS = { Chennai: '+05:30', Muscat: '+04:00' };

function nextDateKey(date) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

function selectedLocation(location, locations) {
  return !locations?.length || isHolidayPlace(location, locations);
}

const NATIONAL_DAY = /republic day|independence day|gandhi jayanti/i;
const NOT_A_FESTIVAL = /republic day|independence day|gandhi jayanti|yearly accounts|annual closing|\belections?\b|local holiday|may day|maharashtra d(?:ay|in)\b|state(?:hood)? day|accession day|national day/i;
// Which of the tab's filters a holiday belongs to; it can be in several.
function holidayKinds(names, { isPublic, isBank }) {
  return [isPublic && 'public', isBank && 'bank', names.some(name => !NOT_A_FESTIVAL.test(name)) && 'festival'].filter(Boolean);
}

function rbiHolidayItems(locations, nowMs) {
  const offices = [...new Set(locations.map(findPlace).map(holidayOffice).filter(Boolean))];
  return offices.flatMap(office => {
    const places = locations.map(findPlace).filter(place => holidayOffice(place) === office);
    // Two states can share an office, as Punjab and Haryana do.
    const area = hasOwnOffice(places[0]) ? places[0].name
      : [...new Set(places.map(place => place.state))].join(' and ');
    return Object.entries(rbi.offices[office] || {}).flatMap(([year, rows]) => rows.map(([day, index]) => {
      const date = `${year}-${day}`;
      const name = rbi.names[index];
      const names = name.split('/').map(part => part.trim());
      const id = `holiday-rbi-${office.toLowerCase().replace(/\W+/g, '-')}-${date}-${index}`;
      const eventEndAt = `${nextDateKey(date)}T00:00:00+05:30`;
      const national = NATIONAL_DAY.test(name);
      return {
        id, hiddenKey: id, canonicalId: id,
        title: `${names.join(' / ')} · ${year}`,
        holidayNames: names, holidayStatus: 'announced', holidayScope: 'banks', holidayOffice: office, holidayArea: area,
        holidayKinds: holidayKinds(names, { isPublic: national, isBank: true }),
        calendarDataset: 'rbi-bank-holidays', calendarCheckedAt: rbi.checkedAt,
        date, eventDateKey: date, releaseDate: date, planDate: date, eventDateEndKey: date,
        eventStartAt: `${date}T00:00:00+05:30`, eventEndAt, expiryAt: eventEndAt,
        category: 'festivals', type: 'festival',
        city: null, region: places[0].state, locationCanonical: area,
        source: rbi.source, sourceUrl: rbi.url, link: rbi.url, sourceAuthority: 'official',
        description: national ? `National holiday. Banks are closed in ${area}.`
          : `Bank holiday in ${area}. Other offices may be open.`,
        dateConfidence: 'official-calendar', datePrecision: 'day', displayEligible: true, plannerEligible: true,
      };
    }));
  }).filter(item => nowMs < Date.parse(item.expiryAt));
}

/** Chosen places whose list for this year or the next is not published yet. */
export function unpublishedHolidayLists(locations = [], now = Date.now()) {
  const year = new Date(now).getUTCFullYear();
  return [year, year + 1].flatMap(value => {
    const places = locations.map(findPlace).filter(place => {
      const office = holidayOffice(place);
      return office && !rbi.offices[office]?.[value];
    }).map(place => place.name);
    return places.length ? [{ year: value, places: [...new Set(places)] }] : [];
  });
}

const sharedKey = item => `${item.date}|${String(item.holidayNames?.[0] || item.title).toLowerCase().replace(/\bday\b|[^a-z]/g, '')}`;
/** One card for a holiday that several chosen states share on the same date. */
export function mergeSharedHolidays(items) {
  const groups = new Map();
  for (const item of items) groups.set(sharedKey(item), [...(groups.get(sharedKey(item)) || []), item]);
  return [...groups.values()].map(([first, ...others]) => (!others.length ? first : {
    ...first,
    holidayKinds: [...new Set([first, ...others].flatMap(item => item.holidayKinds || []))],
    // First, because cards shorten long text.
    description: `Also listed for ${others.map(item => item.holidayArea || item.locationCanonical).join(', ')}. ${first.description}`,
  }));
}

// A calendar item names its place by RBI office, or by the city of its gazette.
export function isHolidayPlace(value, locations) {
  if (value?.holidayOffice) return locations.some(name => holidayOffice(findPlace(name)) === value.holidayOffice);
  const calendar = findPlace(typeof value === 'object' ? value?.city : value);
  return locations.map(findPlace).some(place => place && (place.kind === 'country' || calendar?.country === 'Oman'
    ? place.country === calendar?.country : place.state === calendar?.state));
}

/** A bundled calendar never borrows a feed-fetch time or claims an estimate is announced. */
export function getHolidayCalendarItems(locations = [], now = Date.now()) {
  const nowMs = new Date(now).getTime();
  const groups = new Map();
  for (const row of LOCAL_HOLIDAYS) {
    if (!selectedLocation(row.location, locations)) continue;
    const groupKey = `${row.location}:${row.date}:${row.endDate || row.date}:${row.status}`;
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(row);
  }
  const local = [...groups.values()].map(rows => {
    const row = rows[0];
    const source = HOLIDAY_SOURCES[row.sourceKey];
    const offset = LOCATION_OFFSETS[row.location];
    const eventStartAt = `${row.date}T00:00:00${offset}`;
    const eventEndAt = `${nextDateKey(row.endDate || row.date)}T00:00:00${offset}`;
    const provisional = row.status !== 'announced';
    const bankOnly = rows.every(value => value.scope === 'banks-only');
    const title = rows.map(value => value.title).join(' / ');
    const id = `holiday-${row.location.toLowerCase()}-${row.date.slice(0, 4)}-${rows.map(value => value.key).sort().join('-')}`;
    const scopeDescription = bankOnly
      ? 'Banks only; this is not a general office holiday.'
      : row.location === 'Chennai'
        ? 'Tamil Nadu government offices and commercial / co-operative banks. Private employer leave policies can differ.'
        : 'Oman public and private sectors; essential services may continue under the applicable rules.';
    return {
      id, hiddenKey: id, canonicalId: id,
      title: `${title} · ${row.date.slice(0, 4)}${provisional ? ' (provisional)' : ''}`,
      holidayNames: rows.map(value => value.title),
      holidayStatus: row.status,
      holidayScope: row.scope,
      holidayKinds: holidayKinds(rows.map(value => value.title), { isPublic: !bankOnly, isBank: row.location === 'Chennai' }),
      calendarDataset: HOLIDAY_CALENDAR_VERSION,
      calendarCheckedAt: HOLIDAY_CALENDAR_CHECKED_AT,
      date: row.date, eventDateKey: row.date, releaseDate: row.date, planDate: row.date,
      eventDateEndKey: row.endDate || row.date,
      eventStartAt, eventEndAt, expiryAt: eventEndAt,
      category: 'festivals', type: 'festival',
      city: row.location, locationCanonical: row.location,
      source: source.label, sourceUrl: source.url, link: source.url,
      sourceAuthority: source.authority,
      description: provisional
        ? 'Provisional occasion date. Oman has not announced the 2027 days off; lunar dates and observed leave may change. Check the Ministry of Labour before booking.'
        : scopeDescription,
      dateConfidence: provisional ? 'tentative' : 'official-calendar',
      datePrecision: 'day', displayEligible: true, plannerEligible: !provisional,
    };
  }).filter(item => nowMs < Date.parse(item.expiryAt));
  return [...local, ...rbiHolidayItems(locations || [], nowMs)]
    .sort((a, b) => a.date.localeCompare(b.date) || a.locationCanonical.localeCompare(b.locationCanonical));
}

export function isBundledHoliday(item) {
  return Boolean(item?.calendarDataset);
}
