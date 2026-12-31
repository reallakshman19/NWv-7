import { UP_AHEAD_CITIES, findPlace } from './upAheadPlaces.js';
import { groupMembers } from './upAheadGrouping.js';
import { rememberText } from '../utils/rememberText.js';

const fold = rememberText(value => String(value || '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase()
  .replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim());
const FIELDS = ['title', 'description', 'summary', 'venue', 'city', 'locationCanonical', 'source', 'platform', 'retailer', 'shop', 'eventType', 'organizerName', 'hazard'];
const LISTS = ['platforms', 'areas', 'cities'];

const textOf = item => ` ${groupMembers(item).flatMap(row => [...FIELDS.map(key => row[key]),
  ...LISTS.flatMap(key => (Array.isArray(row[key]) ? row[key] : []))]).map(fold).join(' ')}`;

// A city can be written in several ways, such as Bengaluru and Bangalore.
const spellings = rememberText(word => {
  const key = findPlace(word)?.key;
  const city = key && UP_AHEAD_CITIES.find(row => row.key === key);
  return city ? [...new Set([word, ...[city.name, ...city.aliases].map(fold)])] : [word];
});

export const searchWords = query => fold(query).split(' ').filter(Boolean);

/** Items where every searched word starts a word of the item. */
export function searchUpAhead(items, query) {
  const words = searchWords(query);
  if (!words.length) return [];
  return (items || []).filter(item => {
    const text = textOf(item);
    return words.every(word => spellings(word).some(spelling => text.includes(` ${spelling}`)));
  });
}
