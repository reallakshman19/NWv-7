import directory from '../config/offerDirectory.json';
import { offerCategory, offerType } from '../utils/offerCategories.js';
import { servesPlaces } from './upAheadLocation.js';

export const ALL_OFFERS = { type: 'all', store: 'all', category: 'all' };

// No priced feed exists for these types; they have links and reported sales.
export const UNPRICED_TYPES = ['food', 'travel'];

/** Official pages for the chosen cities, of one type or all. */
export function offerLinks({ type = 'all', store = 'all' } = {}, locations = []) {
  return directory.links.filter(link => (type === 'all' || link.type === type) && (store === 'all' || link.id === store)
    && servesPlaces(link.cities, locations));
}

// A reported fare sale names its airline in the text; a shop's offer has an ID.
// The longest name wins, so "Air India Express" is not also "Air India".
function airlineOf(item) {
  const text = ` ${`${item.title || ''} ${item.description || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  return directory.links.filter(link => link.type === 'travel' && text.includes(` ${(link.alias || link.name).toLowerCase()} `))
    .sort((a, b) => b.name.length - a.name.length)[0]?.id;
}

function typeOf(item, source) {
  const link = offerCategory(item, source) === 'other' && directory.links.find(row => row.id === item.retailerId);
  return link ? link.type : offerType(item, source);
}

export function matchesOfferFilters(item, { type, store, category } = ALL_OFFERS, source) {
  return (type === 'all' || typeOf(item, source) === type)
    && (store === 'all' || (item.retailerId || airlineOf(item)) === store)
    && (category === 'all' || offerCategory(item, source) === category);
}
