import directory from '../config/offerDirectory.json' with { type: 'json' };
import { offerCategory, offerType } from '../utils/offerCategories.js';
import { AIRLINES, airlinesFor, saleAirlines } from './airlines.js';
import { offerMalls, servesOfferPlaces } from './offerPlaces.js';
import areas from '../config/offerAreas.json' with { type: 'json' };

export const ALL_OFFERS = { type: 'all', store: 'all', category: 'all', area: '' };
export const AREA_MAX = 60;

// No priced feed exists for these types; they have links and reported sales.
export const UNPRICED_TYPES = ['food', 'travel'];
// A mall has shops of both kinds, and its list does not say which is which.
const MALL_TYPES = ['stores', 'style'];

/** Every store, airline and mall that can be a saved choice. */
export const offerStoreIds = () => [...directory.links, ...AIRLINES, ...areas.cities.flatMap(row => row.malls)].map(row => row.id);

/** Official pages for the chosen cities, of one type or all. */
export function offerLinks({ type = 'all', store = 'all' } = {}, locations = []) {
  const airlines = airlinesFor(locations).map(row => ({ ...row, type: 'travel' }));
  const sites = directory.links.filter(link => servesOfferPlaces(link.cities, locations));
  return [...sites.filter(link => link.type !== 'travel'), ...airlines, ...sites.filter(link => link.type === 'travel')]
    .filter(link => (type === 'all' || link.type === type) && (store === 'all' || link.id === store));
}

/** Malls of the chosen cities, closest to the area first. */
export function mallLinks({ type = 'all', store = 'all', area = '' } = {}, locations = []) {
  return type === 'all' || MALL_TYPES.includes(type)
    ? offerMalls(locations, area).filter(mall => store === 'all' || mall.id === store) : [];
}

/**
 * The saved filters as the Offline list can use them. Food, airlines and product categories have no
 * in-store offers, so a choice made for the Online list must not leave only links here.
 */
export function inStoreFilters(filters) {
  const link = [...directory.links, ...AIRLINES.map(row => ({ id: row.id, type: 'travel' }))].find(row => row.id === filters.store);
  return { ...filters, category: 'all', type: UNPRICED_TYPES.includes(filters.type) ? 'all' : filters.type,
    store: link && UNPRICED_TYPES.includes(link.type) ? 'all' : filters.store };
}

function typesOf(item, source) {
  const shop = directory.links.find(row => row.id === item.retailerId);
  if (item.kind === 'store' && !shop) return MALL_TYPES;
  const link = offerCategory(item, source) === 'other' && shop;
  return [link ? link.type : offerType(item, source)];
}

export function matchesOfferFilters(item, { type, store, category } = ALL_OFFERS, source) {
  return (type === 'all' || typesOf(item, source).includes(type))
    && (store === 'all' || (item.retailerId ? item.retailerId === store : saleAirlines(item).includes(store)))
    && (category === 'all' || offerCategory(item, source) === category);
}
