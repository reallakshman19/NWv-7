import { describe, expect, it } from 'vitest';
import data from '../config/offerAreas.json';
import { distanceKm, findAreas, offerAreaNames, offerCoverage, offerMalls, servesOfferPlaces } from './offerPlaces.js';
import { UP_AHEAD_CITIES } from './upAheadPlaces.js';

const areas = (query, ...places) => findAreas(query, places).map(area => area.id);

describe('areas and malls', () => {
  it('uses the app’s own city names and one official page per mall', () => {
    const known = new Set(UP_AHEAD_CITIES.map(row => row.name));
    const malls = data.cities.flatMap(row => row.malls);
    expect(new Set(malls.map(mall => mall.id)).size).toBe(malls.length);
    for (const row of data.cities) {
      expect(known.has(row.city), row.city).toBe(!row.extra);
      for (const mall of row.malls) {
        expect(mall.url.startsWith('https://'), mall.id).toBe(true);
        if (mall.area) expect(row.areas.map(area => area.id), mall.id).toContain(mall.area);
      }
      // A mistyped coordinate would put an area far from the others.
      for (const area of row.areas) for (const other of row.areas) expect(distanceKm(area, other), `${area.id} ${other.id}`).toBeLessThan(50);
    }
  });

  it('gives every area of a shared code', () => {
    // The module always answered Azaiba for 130 and Al Ghubrah for 133.
    expect(areas('133', 'Muscat')).toEqual(['al-ghubrah', 'al-khuwair']);
    expect(areas('130', 'Muscat')).toEqual(['azaiba', 'ghala', 'bousher']);
    expect(areas('600026', 'Chennai')).toEqual(['vadapalani']);
    expect(areas('600026', 'Muscat')).toEqual([]);
  });

  it('matches whole words, in Arabic and Tamil too', () => {
    expect(areas('Kotipalli', 'Hyderabad')).toEqual([]); // was Secunderabad
    expect(areas('Al Hailiyat', 'Muscat')).toEqual([]); // was Seeb
    expect(areas('Koti', 'Hyderabad')).toEqual(['central-hyderabad']); // was Secunderabad
    expect(areas('السيب', 'Muscat')).toEqual(['al-seeb']); // was nothing
    expect(areas('அண்ணா நகர்', 'Chennai')).toEqual(['anna-nagar']);
    expect(areas('t.nagar', 'Chennai')).toEqual(['t-nagar']);
    expect(areas('Amerat', 'Muscat')).toEqual(['al-amerat']); // was missing
    expect(areas('Ambattur', 'Chennai')).toEqual(['ambattur']); // was missing
  });

  it('lists the closest malls first', () => {
    const muscat = offerMalls(['Muscat'], '133');
    expect(muscat[0]).toMatchObject({ id: 'oman-avenues', near: 'In this area' });
    expect(muscat.at(-1).near).toBeNull();
    expect(offerMalls(['Muscat'], 'nowhere').map(mall => mall.id)).toEqual(offerMalls(['Muscat']).map(mall => mall.id));
    // An area of one city says nothing about the malls of another.
    expect(offerMalls(['Chennai', 'Muscat'], 'Velachery').filter(mall => mall.city === 'Muscat').every(mall => mall.near === null)).toBe(true);
  });

  it('knows the UAE cities on this tab only', () => {
    expect(offerMalls(['Dubai']).map(mall => mall.id)).toContain('dubai-mall');
    expect(offerMalls(['dxb']).length).toBe(offerMalls(['Dubai']).length);
    expect(servesOfferPlaces(['UAE'], ['Sharjah'])).toBe(true);
    expect(servesOfferPlaces(['UAE'], ['Muscat'])).toBe(false);
    expect(servesOfferPlaces(['India'], ['Dubai'])).toBe(false);
  });

  it('says what each city has', () => {
    expect(['Mumbai', 'Trichy', 'Muscat', 'Dubai', 'Ras Al Khaimah', 'Paris'].map(offerCoverage))
      .toEqual(['Online, mall links', 'Online only', 'Online and in store', 'Airlines and mall links', 'Airlines only', null]);
    expect(offerAreaNames(['Trichy'])).toEqual([]);
  });
});
