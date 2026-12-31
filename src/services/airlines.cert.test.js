import { describe, expect, it } from 'vitest';
import handChecked from '../config/airlineOffers.json';
import { AIRLINES, AIRLINE_GROUPS, airlineOffers, airlinesFor, airlinesNamedIn, findAirline, isUsableFareSale, suspensionNote } from './airlines.js';
import { findPlace } from './upAheadPlaces.js';

const NOW = Date.parse('2026-12-31T08:00:00Z');
const ids = rows => rows.map(row => row.id);
const sale = (title, extra) => ({ title, publishedAt: NOW - 3600000, ...extra });

describe('airline list', () => {
  it('is complete, without repeats, and uses places the app knows', () => {
    expect(new Set(ids(AIRLINES)).size).toBe(AIRLINES.length);
    expect(new Set(AIRLINES.map(row => row.code)).size).toBe(AIRLINES.length);
    for (const row of AIRLINES) {
      expect(AIRLINE_GROUPS[row.group], row.id).toBeTruthy();
      expect(row.url === null || row.url.startsWith('https://'), row.id).toBe(true);
      for (const city of row.cities) expect(city === 'UAE' || Boolean(findPlace(city)), `${row.id} ${city}`).toBe(true);
      // Each finds its own name, however similar the others are.
      expect(airlinesNamedIn(`${row.name} sale`), row.id).toEqual([row.id]);
    }
  });

  it('gives each city its own airlines', () => {
    expect(ids(airlinesFor(['Trichy']))).toEqual(expect.arrayContaining(['indigo', 'air-arabia', 'batik-air', 'srilankan', 'scoot']));
    expect(ids(airlinesFor(['Trichy']))).not.toContain('lufthansa');
    expect(ids(airlinesFor(['Muscat']))).toEqual(expect.arrayContaining(['oman-air', 'salamair', 'flynas', 'turkish-airlines', 'pegasus']));
    expect(ids(airlinesFor(['Muscat']))).not.toContain('akasa');
    expect(ids(airlinesFor(['Dubai']))).toContain('emirates');
    expect(ids(airlinesFor(['Dubai']))).not.toContain('star-air');
  });

  it('does not take a country, a stadium or a colour for an airline', () => {
    expect(airlinesNamedIn('United Arab Emirates property sale')).toEqual([]);
    expect(airlinesNamedIn('Emirates Stadium tickets, Etihad Stadium tickets, indigo jeans')).toEqual([]);
    expect(airlinesNamedIn('Air India Express and Air India sale')).toEqual(['air-india-express', 'air-india']);
  });
});

describe('reported fare sales', () => {
  it('show only for airlines of the chosen cities', () => {
    // The tab showed every airline sale to everyone.
    expect(isUsableFareSale(sale('Akasa Air sale: fares from Rs 1,499'), ['Muscat'], NOW)).toBe(false);
    expect(isUsableFareSale(sale('Akasa Air sale: fares from Rs 1,499'), ['Chennai'], NOW)).toBe(true);
    expect(isUsableFareSale(sale('SalamAir winter sale'), ['Muscat'], NOW)).toBe(true);
    // A rival in the summary does not make it a sale of theirs.
    expect(isUsableFareSale(sale('Star Air sale', { description: 'IndiGo is a rival.' }), ['Chennai'], NOW)).toBe(false);
  });

  it('go when the booking period is over or the day is long past', () => {
    expect(isUsableFareSale(sale('IndiGo sale: book by 28 December'), ['Chennai'], NOW)).toBe(false);
    expect(isUsableFareSale(sale('IndiGo sale: book by 4 January'), ['Chennai'], NOW)).toBe(true);
    // On the live site on 30 December 2026.
    expect(isUsableFareSale(sale('IndiGo Launches Independence Day Sale'), ['Chennai'], NOW)).toBe(false);
    expect(isUsableFareSale(sale('IndiGo Launches Independence Day Sale'), ['Chennai'], Date.parse('2027-08-10T00:00:00Z'))).toBe(true);
    expect(isUsableFareSale(sale('Air India Republic Day sale'), ['Chennai'], NOW)).toBe(true);
  });

  it('leave out an airline that is not flying, until its restart', () => {
    const spicejet = findAirline('spicejet');
    const later = Date.parse('2027-01-22T00:00:00Z');
    expect(isUsableFareSale(sale('SpiceJet sale'), ['Chennai'], NOW)).toBe(false);
    expect(isUsableFareSale(sale('SpiceJet sale'), ['Chennai'], later)).toBe(true);
    expect(suspensionNote(spicejet, NOW)).toBe('Scheduled flights are suspended until 21 January 2027 (checked 31 December 2026).');
    expect(suspensionNote(spicejet, later)).toMatch(/Check that they have restarted/);
    expect(suspensionNote(findAirline('indigo'), NOW)).toBeNull();
  });
});

describe('offers read on airline pages', () => {
  it('carry a source, a check date and a known airline', () => {
    for (const row of handChecked.offers) {
      const host = new URL(findAirline(row.airline).url).hostname;
      expect(new URL(row.url).hostname, row.id).toBe(host);
      expect(row.checkedOn, row.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('end on their last booking day, and undated ones after 30 days', () => {
    const at = (time, places = ['Mumbai']) => ids(airlineOffers(places, Date.parse(time)));
    expect(at('2027-01-03T20:59:00Z')).toContain('riyadh-air-global-sale');
    expect(at('2027-01-03T21:00:00Z')).not.toContain('riyadh-air-global-sale');
    expect(at('2027-01-29T00:00:00Z')).toContain('air-india-student');
    expect(at('2027-01-31T00:00:00Z')).toEqual(['air-india-premium-economy']);
    expect(at('2027-02-01T00:00:00Z')).toEqual([]);
    expect(at('2026-12-31T08:00:00Z', ['Muscat'])).not.toContain('riyadh-air-global-sale');
  });
});
