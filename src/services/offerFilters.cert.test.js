import { describe, expect, it } from 'vitest';
import { ALL_OFFERS, inStoreFilters, matchesOfferFilters, offerLinks } from './offerFilters.js';
import { classifyRetailOffer } from './upAheadLocalPolicy.js';
import { offerCategory, offerType } from '../utils/offerCategories.js';
import { capOffers, mergeRetailOffers, parseRetailOffers, withoutFailedSources } from '../../scripts/retail-offers/parseRetailOffers.mjs';
import { selectRetailOffers } from './retailOffers.js';
import policy from '../config/retailOfferSources.json';

const now = Date.now();
const source = id => policy.sources.find(row => row.id === id);
const only = change => ({ ...ALL_OFFERS, ...change });
const pothys = n => `<product-card><img alt="Saree"><a href="/products/saree-${n}">Green Budget Silk Saree ${'abc'[n] || n}</a>
  <price-list><compare-at-price>₹3305.00</compare-at-price><sale-price>₹1652.50</sale-price><span>(50% OFF)</span></price-list></product-card>`;
const lotus = (kind, n) => `<div class="tp-product-item-1"><a href="/product/${kind}/tv-${n}/${n}"><img src="https://cdn.lotuselectronics.com/${n}.webp"></a>
  <div class="discount-ribbon">42% OFF</div><h4 title="Sony 4K TV number ${n}">Sony</h4><span class="new-price">4,89,990</span><span class="old-price">8,39,900</span></div>`;

describe('filters on the Offline list', () => {
  it('drops a choice that no in-store offer can match, and keeps the rest', () => {
    for (const change of [{ type: 'food' }, { type: 'travel' }, { type: 'travel', store: 'air-india' }, { type: 'food', store: 'swiggy' }, { type: 'style', category: 'fashion' }])
      expect(inStoreFilters(only(change)), JSON.stringify(change)).toEqual(only({ type: change.type === 'style' ? 'style' : 'all' }));
    const kept = only({ type: 'stores', store: 'lulu-oman', area: 'Seeb' });
    expect(inStoreFilters(kept)).toEqual(kept);
    expect(inStoreFilters(only({ store: 'city-centre-muscat' })).store).toBe('city-centre-muscat');
  });
});

describe('offer sources', () => {
  it('reads both prices from the Pothys and Lotus pages', () => {
    expect(parseRetailOffers(pothys(0), source('pothys-in'), now)).toMatchObject([
      { title: 'Green Budget Silk Saree a', price: 1652.5, previousPrice: 3305, discountPercent: 50, url: 'https://www.pothys.com/products/saree-0' }]);
    expect(parseRetailOffers(lotus('4k-tv', 1), source('lotus-in'), now)).toMatchObject([
      { title: 'Sony 4K TV number 1', price: 489990, previousPrice: 839900, discountPercent: 42 }]);
  });

  it('limits one kind of product within a shop', () => {
    const html = [1, 2, 3, 4].map(n => lotus('4k-tv', n)).join('') + lotus('iphones', 5);
    const rows = parseRetailOffers(html, source('lotus-in'), now);
    expect(rows).toHaveLength(5);
    expect(capOffers(rows, source('lotus-in'), 20).map(row => row.title.slice(-1))).toEqual(['1', '2', '5']);
  });

  it('drops Amazon and Flipkart prices when they fail, but keeps other shops', () => {
    const row = id => ({ retailerId: id });
    const previous = { items: ['amazon-in', 'flipkart-in', 'lotus-in'].map(row) };
    expect(withoutFailedSources(previous, ['flipkart-in', 'lotus-in'], policy).items).toEqual([row('amazon-in'), row('lotus-in')]);
    expect(withoutFailedSources({}, ['amazon-in'], policy).items).toEqual([]);
  });

  it('shows a nationwide online offer in every Indian city and not in Oman', () => {
    const rows = parseRetailOffers(lotus('4k-tv', 1), source('lotus-in'), now);
    const snapshot = { ...mergeRetailOffers({}, rows, now, ['lotus-in'], policy), retailers: {} };
    expect(selectRetailOffers(snapshot, { locations: ['Jaipur'], now })).toHaveLength(1);
    expect(selectRetailOffers(snapshot, { locations: ['Muscat'], now })).toHaveLength(0);
  });
});

describe('offer filters', () => {
  it('sorts products into types and categories', () => {
    const kind = title => [offerType({ title }), offerCategory({ title })];
    expect(kind('Back Cover for Samsung Galaxy S24')).toEqual(['style', 'accessories']);
    expect(kind('Braided USB Type C Cable for Realme mobile')).toEqual(['style', 'accessories']);
    expect(kind('Haier 5 star washing machine')).toEqual(['style', 'electronics']);
    expect(kind('Aashirvaad atta 5 kg')).toEqual(['stores', 'grocery']);
    expect(kind('Something unusual')).toEqual(['stores', 'other']);
  });

  it('filters by type, store and category', () => {
    const tv = { title: 'Sony TV', retailerId: 'lotus-in' };
    expect(matchesOfferFilters(tv, only({ type: 'style', store: 'lotus-in', category: 'electronics' }), source('lotus-in'))).toBe(true);
    expect(matchesOfferFilters(tv, only({ type: 'food' }))).toBe(false);
    expect(matchesOfferFilters(tv, only({ store: 'croma' }))).toBe(false);
    expect(matchesOfferFilters({ title: 'Croma Black Friday sale', retailerId: 'croma' }, only({ type: 'style' }))).toBe(true);
  });

  it('tells airlines with similar names apart', () => {
    const sale = title => ({ title, category: 'airlines' });
    expect(matchesOfferFilters(sale('Air India Express sale'), only({ type: 'travel', store: 'air-india-express' }))).toBe(true);
    expect(matchesOfferFilters(sale('Air India Express sale'), only({ store: 'air-india' }))).toBe(false);
    expect(matchesOfferFilters(sale('SalamAir sale for Oman travellers'), only({ store: 'oman-air' }))).toBe(false);
  });

  it('offers official pages only for the chosen cities', () => {
    const ids = (filters, places) => offerLinks(filters, places).map(link => link.id);
    expect(ids({ type: 'food' }, ['Muscat'])).toEqual(['talabat']);
    expect(ids({ type: 'food' }, ['Mumbai'])).toContain('swiggy');
    expect(ids({ type: 'style' }, ['Mumbai'])).not.toContain('vasanth');
    expect(ids({ type: 'style' }, ['Trichy'])).toContain('vasanth');
  });

  it('recognises Indian chains without the word India', () => {
    expect(classifyRetailOffer({ title: 'Croma Black Friday sale: offers on iPhones' }, ['Pune'])).toMatchObject({ market: 'india', online: true, offline: true });
    expect(classifyRetailOffer({ title: 'Croma Black Friday sale: offers on iPhones' }, ['Muscat'])).toBeNull();
  });
});
