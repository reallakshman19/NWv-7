#!/usr/bin/env node
// Writes src/services/storyRanking/settings/places_cities.json from the GeoNames
// city table that the Python package "geonamescache" carries (cities5000.json).
// Usage: node scripts/story-ranking/build_place_cities.mjs <cities5000.json>
// GeoNames data is licensed CC BY 4.0: keep the credit in the output.
import fs from 'node:fs';

const input = process.argv[2];
if (!input) { console.error('Give the path of cities5000.json'); process.exit(2); }
const out = new URL('../../src/services/storyRanking/settings/places_cities.json', import.meta.url);
const places = JSON.parse(fs.readFileSync(new URL('../../src/services/storyRanking/settings/places.json', import.meta.url), 'utf8'));
const curated = new Set(places.places.flatMap(row => [row.name, ...(row.aliases || [])]).map(name => name.toLowerCase()));
const blocked = new Set(places.notPlaces.map(name => name.toLowerCase()));

const plain = text => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘ʼ`']/g, '');
const latin = name => /^[A-Za-z][A-Za-z .-]{2,}$/.test(name);
const INDIAN_STATE = places.geonamesIndianStates;
// Smaller places matter more near home.
const floor = row => (row.countrycode === 'IN' ? (row.admin1code === '25' ? 8_000 : 60_000) : row.countrycode === 'OM' ? 0
  : ['AE', 'QA', 'BH', 'KW', 'SA', 'YE', 'LK', 'BD', 'NP', 'PK', 'GB', 'IL', 'PS', 'UA', 'LB'].includes(row.countrycode) ? 120_000 : 350_000);

const best = new Map();
for (const row of Object.values(JSON.parse(fs.readFileSync(input, 'utf8')))) {
  if (row.population < floor(row)) continue;
  const name = plain(row.name);
  if (!latin(name) || blocked.has(name.toLowerCase()) || curated.has(name.toLowerCase())) continue;
  const key = `${name.toLowerCase()}|${row.countrycode}|${row.countrycode === 'IN' ? row.admin1code : ''}`;
  if ((best.get(key)?.population ?? -1) >= row.population) continue;
  best.set(key, { name, population: row.population, row });
}
const rows = [...best.values()].sort((a, b) => b.population - a.population).map(({ name, population, row }) => {
  const radius = Math.max(3, Math.min(35, Math.round(Math.sqrt(population / 20_000) * 3)));
  return [name, +row.latitude.toFixed(2), +row.longitude.toFixed(2), radius, row.countrycode, row.countrycode === 'IN' ? INDIAN_STATE[row.admin1code] || '' : ''];
});
fs.writeFileSync(out, `{\n"version": 1,\n"credit": "City positions: GeoNames (https://www.geonames.org), CC BY 4.0, through geonamescache. Filtered and shortened.",\n"columns": ["name", "lat", "lon", "radiusKm", "country", "state"],\n"rows": [\n${rows.map(row => JSON.stringify(row)).join(',\n')}\n]\n}\n`);
console.log(`${rows.length} cities, ${Math.round(fs.statSync(out).size / 1024)} KB`);
