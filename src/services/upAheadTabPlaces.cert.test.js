import { afterEach, describe, expect, it, vi } from 'vitest';
import { allPlaces, categoryPlaces, mainPlaces, needsPlaceFiles, ownPlaces, placeCoverage, tabPlaces, togglePlace, withPlaces } from './upAheadTabPlaces.js';
import { fetchPlaceFiles, placeFileIds } from './upAheadPlaceFiles.js';
import { fetchStaticUpAheadData, sanitizeUpAheadData } from './upAheadService.js';
import { getVisibleUpAheadProjection } from './upAheadProjection.js';
import { isHolidayPlace } from './holidayCalendar.js';
import { UP_AHEAD_CITIES } from './upAheadPlaces.js';

const NOW = Date.now(), DAY = 86_400_000;
const event = (id, city, region, extra = {}) => ({ id, title: `Craft fair ${id}`, url: `https://example.org/${id}`, category: 'events', city, region,
  publishedAt: NOW - 3_600_000, eventStartAt: NOW + 2 * DAY, eventEndAt: NOW + 2 * DAY + 7_200_000, expiryAt: NOW + 2 * DAY + 7_200_000,
  datePrecision: 'time', dateConfidence: 'explicit', plannerEligible: true, displayEligible: true, ...extra });
const files = {
  mumbai: [event('mumbai', 'Mumbai', 'maharashtra')], pune: [event('pune', 'Pune', 'maharashtra')], chennai: [event('chennai', 'Chennai', 'tn')],
  india: [event('state', null, 'maharashtra'), event('kerala', null, 'kerala'), event('national', null, 'india')], oman: [],
};
const kinds = { india: 'country', oman: 'country' };
function serve(missing = []) {
  const asked = [];
  vi.stubGlobal('fetch', vi.fn(async url => {
    const name = String(url).split('?')[0].split('/').pop().replace('.json', '');
    asked.push(name);
    const body = name === 'manifest' ? { schemaVersion: 1, fetchedAt: NOW, acquisitionSummary: { status: 'success', byCategory: {} }, sourceStatuses: {},
      places: Object.keys(files).map(id => ({ id, name: id, kind: kinds[id] || 'city', path: `${id}.json` })) }
      : name === 'up_ahead' ? { schemaVersion: 1, fetchedAt: NOW, items: [files.chennai[0], files.india[2]], pendingItems: [] }
        : { schemaVersion: 1, place: name, items: files[name], pendingItems: [] };
    return missing.includes(name) ? { ok: false, status: 404 } : { ok: true, status: 200, json: async () => structuredClone(body), headers: new Headers() };
  }));
  return asked;
}
afterEach(() => { vi.unstubAllGlobals(); });

describe('places for each tab', () => {
  const old = { locations: ['Chennai', 'Muscat'], categories: {} };

  it('leaves older settings as they were', () => {
    for (const tab of ['offers', 'releases', 'events', 'alerts', 'holidays', 'civics']) expect(tabPlaces(old, tab)).toEqual(['Chennai', 'Muscat']);
    expect(mainPlaces({ locations: [] })).toEqual(['Chennai', 'Muscat']);
    expect(needsPlaceFiles(old)).toBe(false);
  });

  it('changes one tab and leaves the others alone', () => {
    const next = withPlaces(old, 'events', ['Mumbai']);
    expect(tabPlaces(next, 'events')).toEqual(['Mumbai']);
    expect(categoryPlaces(next, 'sports')).toEqual(['Mumbai']);
    expect(tabPlaces(next, 'alerts')).toEqual(['Chennai', 'Muscat']);
    expect(allPlaces(next)).toEqual(['Chennai', 'Muscat', 'Mumbai']);
    expect(needsPlaceFiles(next)).toBe(true);
    expect(ownPlaces(withPlaces(next, 'events', null), 'events')).toBeNull();
    expect(old.tabs).toBeUndefined();
  });

  it('knows one city under any of its names and never empties the main list', () => {
    expect(togglePlace(['Bengaluru', 'Chennai'], 'Bangalore')).toEqual(['Chennai']);
    expect(allPlaces({ locations: ['Madras', 'Chennai'] })).toEqual(['Madras']);
    expect(withPlaces(old, null, [])).toBe(old);
  });

  it('says honestly what each tab has for a city', () => {
    expect([placeCoverage('events', 'Mumbai'), placeCoverage('events', 'Jaipur'), placeCoverage('holidays', 'Coimbatore'), placeCoverage('holidays', 'Mumbai'), placeCoverage('offers', 'Mumbai'), placeCoverage('offers', 'Muscat')])
      .toEqual(['Full', 'Basic', 'Full', 'Bank holidays', 'Online, mall links', 'Online and in store']);
  });

  it('gives Tamil Nadu cities the Tamil Nadu gazette, never another state\'s', () => {
    expect(isHolidayPlace('Chennai', ['Coimbatore'])).toBe(true);
    expect(isHolidayPlace('Chennai', ['Mumbai'])).toBe(false);
    expect(isHolidayPlace('Muscat', ['Oman'])).toBe(true);
  });
});

describe('files for the chosen cities', () => {
  it('downloads only the chosen cities and their countries', async () => {
    const asked = serve();
    const data = await fetchPlaceFiles(['Mumbai', 'Pune']);
    expect(asked.sort()).toEqual(['india', 'manifest', 'mumbai', 'pune']);
    expect(data.items.map(item => item.id).sort()).toEqual(['kerala', 'mumbai', 'national', 'pune', 'state']);
    expect(UP_AHEAD_CITIES.every(city => placeFileIds([city.name]).length === 2)).toBe(true);
  });

  it('shows a Mumbai user the city, state and country, and nothing for Chennai', async () => {
    serve();
    const settings = { locations: ['Mumbai'], categories: { events: true } };
    const data = await fetchStaticUpAheadData(settings);
    const view = getVisibleUpAheadProjection({ data: sanitizeUpAheadData(data), settings: { upAhead: settings }, now: NOW });
    expect(view.eventItems.map(item => item.id).sort()).toEqual(['mumbai', 'national', 'state']);
  });

  it('keeps the single combined file for the home cities', async () => {
    const asked = serve();
    await fetchStaticUpAheadData({ locations: ['Chennai', 'Trichy', 'Muscat'] });
    expect(new Set(asked)).toEqual(new Set(['up_ahead']));
  });

  it('keeps the other cities when one is missing, and says coverage is partial', async () => {
    serve(['pune']);
    const data = await fetchPlaceFiles(['Mumbai', 'Pune']);
    expect(data.items.some(item => item.id === 'mumbai')).toBe(true);
    expect(data).toMatchObject({ missingPlaces: ['pune'], acquisitionSummary: { status: 'partial' } });
  });

  it('falls back to the combined file when place files are unavailable', async () => {
    const asked = serve(['manifest']);
    const data = await fetchStaticUpAheadData({ locations: ['Mumbai'] });
    expect(asked).toContain('up_ahead');
    const view = getVisibleUpAheadProjection({ data: sanitizeUpAheadData(data), settings: { upAhead: { locations: ['Mumbai'] } }, now: NOW });
    expect(view.eventItems.map(item => item.id)).toEqual(['national']);
    expect(data.acquisitionSummary.status).toBe('partial');
  });
});
