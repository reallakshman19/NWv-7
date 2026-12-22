import { describe, expect, it } from 'vitest';
import { WEATHER_LOCATION_REGISTRY } from './weatherLocations.js';
import { UP_AHEAD_CITIES, findPlace, placesNamedIn } from './upAheadPlaces.js';
import { isReleaseNearby, matchesUpAheadLocation } from './upAheadLocation.js';

const names = text => placesNamedIn(text).map(place => place.name);

describe('one place list', () => {
  it('offers every Indian Weather city plus Muscat, under any of its names', () => {
    const weather = Object.values(WEATHER_LOCATION_REGISTRY).filter(row => row.country === 'India' || row.key === 'muscat');
    expect(UP_AHEAD_CITIES.map(row => row.key)).toEqual(weather.map(row => row.key));
    expect(UP_AHEAD_CITIES).toHaveLength(51);
    for (const row of weather) for (const name of [row.key, row.display, ...row.aliases]) expect(findPlace(name)).toMatchObject({ kind: 'city', key: row.key });
  });
  it('reads whole place names only', () => {
    expect(names('Navi Mumbai Marathon')).toEqual(['Navi Mumbai']);
    expect(names('Bengaluru to Madras rail block')).toEqual(['Bangalore', 'Chennai']);
    expect(names('Punekar food in the om chant hall')).toEqual([]);
  });
});

describe('who sees what', () => {
  const sees = (city, item) => matchesUpAheadLocation(item, [city]);
  const items = {
    chennai: { city: 'Chennai', region: 'tn' }, mumbai: { city: 'Mumbai' }, pune: { city: 'Pune' },
    tamilNadu: { region: 'tn', title: 'State craft fair' }, maharashtra: { region: 'maharashtra', title: 'State craft fair' },
    india: { region: 'india', title: 'National craft fair' }, oman: { region: 'oman', title: 'National craft fair' },
    namedChennai: { region: 'india', title: 'Craft fair in Chennai' }, namedState: { region: 'india', title: 'Craft fair across Kerala' },
  };
  const seenBy = city => Object.keys(items).filter(key => sees(city, items[key]));
  it('gives each city its own, state and national items only', () => {
    expect(seenBy('Mumbai')).toEqual(['mumbai', 'maharashtra', 'india']);
    expect(seenBy('Chennai')).toEqual(['chennai', 'tamilNadu', 'india', 'namedChennai']);
    expect(seenBy('Madurai')).toEqual(['tamilNadu', 'india']);
    expect(seenBy('Kochi')).toEqual(['india', 'namedState']);
    expect(seenBy('Muscat')).toEqual(['oman']);
  });
  it('accepts either name of a city and keeps an unlisted saved place working', () => {
    expect(sees('Bengaluru', { city: 'Bangalore' })).toBe(true);
    expect(sees('Salalah', { city: 'Salalah' })).toBe(true);
    expect(sees('Salalah', { city: 'Muscat' })).toBe(false);
  });
  it('ignores a publisher name, and shows films nationwide', () => {
    expect(sees('Mumbai', { region: 'india', title: 'Craft fair dates out', description: 'Craft fair dates out Kerala TV', source: 'Kerala TV' })).toBe(true);
    const film = { category: 'movies', city: 'Kerala', region: 'india', title: 'Mumbai Saga release date' };
    expect(['Chennai', 'Mumbai', 'Guwahati'].every(city => isReleaseNearby(film, [city]))).toBe(true);
    expect(isReleaseNearby(film, ['Muscat'])).toBe(false);
  });
});
