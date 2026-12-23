import { describe, expect, it } from 'vitest';
import { getUpAheadCoverageNote } from './upAheadCoverage.js';

const row = (failedSources, byLocation) => ({ attemptedSources: 3, successfulSources: 3 - failedSources, failedSources,
  byLocation: byLocation && Object.fromEntries(Object.entries(byLocation).map(([key, count]) => [key, { failedSources: count }])) });
const summary = { status: 'partial', byCategory: {
  civic: row(1, { Chennai: 1, Muscat: 0 }), weather_alerts: row(1, { Chennai: 1, Muscat: 0 }),
  events: row(1, { Delhi: 1, Chennai: 0 }), shopping: row(1, { 'online-india': 1 }) } };
const statuses = {
  'tneb-shutdowns': { category: 'civic', city: 'Chennai', source: 'TNEB', ok: false },
  'imd-nowcast': { category: 'weather_alerts', city: 'Chennai', source: 'IMD Chennai', ok: false },
  'oman-calendar': { category: 'events', city: 'Muscat', source: 'Experience Oman', ok: true },
};
const note = (locations, more = {}, acquisition = summary) => getUpAheadCoverageNote(acquisition, statuses, { locations, ...more });

describe('Up Ahead coverage note', () => {
  it('says nothing to someone whose own places were all checked', () => {
    expect(note(['Muscat'])).toBeNull();
    expect(note(['Chennai'], {}, { ...summary, status: 'success' })).toBeNull();
  });

  it('names the failed sources of the places followed', () => {
    const text = note(['Chennai', 'Muscat']);
    expect(text).toContain('TNEB (civic)');
    expect(text).toContain('IMD Chennai (weather)');
    expect(text).toContain('some offer searches for India');
    expect(text).not.toMatch(/Delhi|Muscat|some civic|some weather/);
    expect(note(['Delhi'])).toBe('Could not check some offer searches for India; some event searches for Delhi.');
  });

  it('follows the places of each tab and the categories switched off', () => {
    expect(note(['Muscat'], { tabs: { civics: ['Chennai'] } })).toBe('Could not check TNEB (civic) for Chennai.');
    expect(note(['Chennai'], { categories: { civic: false, weather_alerts: false, shopping: false } })).toBeNull();
  });

  it('counts a national warning source for Indian places only', () => {
    const national = { ndma: { category: 'weather_alerts', city: null, source: 'NDMA SACHET', ok: false } };
    const evidence = { status: 'partial', byCategory: { weather_alerts: row(1, {}) } };
    expect(getUpAheadCoverageNote(evidence, national, { locations: ['Kochi'] })).toBe('Could not check NDMA SACHET (weather) for India.');
    expect(getUpAheadCoverageNote(evidence, national, { locations: ['Muscat'] })).toBeNull();
  });

  it('stays general when the evidence does not name places, and reports a missing city file', () => {
    expect(note(['Muscat'], {}, { status: 'partial', byCategory: { events: row(1) } })).toMatch(/^Some sources/);
    expect(note(['Muscat'], {}, { ...summary, placesUnavailable: true })).toMatch(/^Some sources/);
    expect(note(['Muscat'], {}, { ...summary, missingPlaces: ['Kochi'] })).toBe('Could not check the saved list for Kochi.');
  });
});
