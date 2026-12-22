// Builds src/config/upAheadPlaces.json from the Weather city list, so both tabs
// offer the same Indian cities. The site and the Python collectors read the file.
//   node scripts/generate_upahead_places.mjs [--check]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WEATHER_LOCATION_REGISTRY } from '../src/services/weatherLocations.js';

const OUT = fileURLToPath(new URL('../src/config/upAheadPlaces.json', import.meta.url));
// Cities searched directly. The others rely on state and national searches.
const FULL = ['chennai', 'trichy', 'muscat', 'bangalore', 'mumbai', 'delhi', 'hyderabad', 'kolkata', 'pune', 'kochi'];
// The combined up_ahead.json covers these. Other choices load per-city files.
const HOME = ['chennai', 'trichy', 'muscat'];
const EXTRA_ALIASES = { muscat: ['seeb', 'al seeb', 'ghubrah', 'al ghubrah', 'mawaleh'], trichy: ['tiruchirapali', 'tiruchirrappalli'] };
const COUNTRIES = [
  { name: 'India', code: 'india', aliases: ['in', 'bharat'], offsetMinutes: 330 },
  { name: 'Oman', code: 'oman', aliases: ['om'], offsetMinutes: 240 },
];
const STATE_CODES = { 'Tamil Nadu': { code: 'tn', aliases: ['tamilnadu'] } };
// States without a listed city still need recognising, so their news is not
// mistaken for national news.
const OTHER_STATES = ['Goa', 'Odisha', 'Himachal Pradesh', 'Uttarakhand', 'Puducherry', 'Sikkim', 'Meghalaya', 'Manipur',
  'Mizoram', 'Nagaland', 'Tripura', 'Arunachal Pradesh'];
const ELSEWHERE = ['London', 'New York', 'Dubai', 'Abu Dhabi', 'Doha', 'Singapore', 'Riyadh'];

const cities = Object.values(WEATHER_LOCATION_REGISTRY).filter(row => row.country === 'India' || row.key === 'muscat').map(row => ({
  key: row.key, name: row.display, state: row.region, country: row.country,
  aliases: [...new Set([...row.aliases, ...(EXTRA_ALIASES[row.key] || [])])].filter(alias => alias !== row.display.toLowerCase()),
  coverage: FULL.includes(row.key) ? 'full' : 'basic', ...(HOME.includes(row.key) ? { home: true } : {}),
}));
const states = [...new Set(cities.map(row => JSON.stringify([row.state, row.country])))].map(JSON.parse)
  .concat(OTHER_STATES.map(name => [name, 'India']))
  .map(([name, country]) => ({ name, country, code: STATE_CODES[name]?.code || name.toLowerCase(), aliases: STATE_CODES[name]?.aliases || [] }));
const text = `${JSON.stringify({ generatedBy: 'scripts/generate_upahead_places.mjs', countries: COUNTRIES, states, cities, elsewhere: ELSEWHERE }, null, 1)}\n`;

if (process.argv.includes('--check')) {
  if (fs.readFileSync(OUT, 'utf8') !== text) { console.error('upAheadPlaces.json is out of date: run node scripts/generate_upahead_places.mjs'); process.exit(1); }
  console.log(`PASS: ${cities.length} places match the Weather list`);
} else fs.writeFileSync(OUT, text);
