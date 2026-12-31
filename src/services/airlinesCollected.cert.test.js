import { describe, expect, it } from 'vitest';
import policy from '../config/retailOfferSources.json';
import { collectAirlineOffers, mergeAirlineOffers, omanAirSalesIn, parseMalaysiaPromotions, parseOmanAirSale } from '../../scripts/retail-offers/collectAirlineOffers.mjs';
import { mergeRetailOffers } from '../../scripts/retail-offers/parseRetailOffers.mjs';
import { retailSnapshotContent, validateAirlineOffer } from '../utils/retailOfferContract.js';
import { airlineOffers, findAirline } from './airlines.js';
import { validateRetailSnapshot } from './retailOffers.js';

const now = Date.parse('2026-12-31T08:00:00Z');
const [malaysia, oman] = policy.airlineSources;
const list = rows => JSON.stringify({ ':items': { root: { promoChildPageProperties: rows } } });
const tile = (tileTitle, promoTileDescription, promoTileIconText, slug, validityPeriod, tag = 'flights') => ({ tileTitle, promoTileDescription, promoTileIconText,
  ctaUrl: `/in/en/promotions/${slug}`, validityPeriod, promoTag: [{ name: tag }] });
// Tiles of the list on 31 December 2026.
const YEAR_END = tile('Exciting year-end offers', 'Embrace new adventures in 2027 with limited-time exclusive fares.', 'Book by 2 Jan 2027', 'time-for-merry-moments', '02 Jan 2027');
const TILES = [
  tile("Discover Brisbane's charm", 'From city streets to sandy shores, discover the best of Brisbane. ', 'Book by 31 Dec 2026', 'time-for-brisbane', '31 Dec 2026'),
  YEAR_END,
  tile('Malaysia Airlines A330neo | Fly Delhi to Kuala Lumpur', 'Enjoy exclusive fares on flights to Sydney.', 'Book now', 'a330neo-flights-delhi-kuala-lumpur', '31 Jan 2027'),
  tile('Discover more tropical adventures across Asia', 'Explore Krabi and Cebu with exclusive fares.', 'Book now', 'time-for-new-discoveries', '31 May 2026'),
  tile('Save More with MHholidays', 'Up to 30% savings on flight and hotel bookings.', 'Book Now!', 'save-more-mhholidays', undefined, 'flight-hotel-packages'),
];

describe('Malaysia Airlines promotions for India', () => {
  const read = (...rows) => parseMalaysiaPromotions(list(rows), malaysia, now);

  it('gives the flight offer that names its last booking day, and no advertising', () => {
    expect(read(...TILES)).toMatchObject([{ airline: 'malaysia-airlines', title: 'Exciting year-end offers', benefit: 'Special fares, no amount stated', bookBy: '2027-01-02',
      url: 'https://www.malaysiaairlines.com/in/en/promotions/time-for-merry-moments.html' }]);
  });

  it('states a discount only when the airline does', () => {
    expect(read({ ...YEAR_END, promoTileDescription: 'Enjoy up to 15% off fares.' })[0].benefit).toBe('Up to 15% off');
  });

  it('takes the earlier day when the list holds two, and drops an ended offer', () => {
    // One tile said "Book by 31 Dec 2026" beside a validity of 24 December.
    expect(read({ ...YEAR_END, promoTileIconText: 'Book by 31 Jan 2027', validityPeriod: '20 Jan 2027' })[0].bookBy).toBe('2027-01-20');
    expect(read({ ...YEAR_END, promoTileIconText: 'Book by 31 Jan 2027', validityPeriod: '24 Dec 2026' })).toEqual([]);
    expect(read({ ...YEAR_END, promoTileIconText: 'Book by 30 Dec 2026', validityPeriod: '30 Dec 2026' })).toEqual([]);
  });

  it('never links outside the promotions pages', () => {
    for (const ctaUrl of ['https://example.org/in/en/promotions/a', '/my/en/promotions/a', '/in/en/promotions/../../login', undefined])
      expect(read({ ...YEAR_END, ctaUrl }), String(ctaUrl)).toEqual([]);
  });

  it('tells an unknown page from one without offers', () => {
    expect(() => read()).toThrow('UNRECOGNISED_LISTING');
    expect(read(TILES[0])).toEqual([]);
  });
});

// Shortened from the announcements of 2026.
const card = (title, date, slug) => `<div class="card-block"><div class="section-title mb-2">${title}</div><p class="text-muted">Date : ${date}</p><a href="/PressRelease/${slug}">Read More</a></div>`;
const release = (...texts) => `<div id="press_value">${texts.map(text => `<p><span>${text}</span></p>`).join('')}</div>`;
const NEWS = [
  card('Oman Air Named 2027 APEX Five Star™ Major Airline', '22 09, 2026', 'apex'),
  card('Oman Air Announces Global Sale with Fares starting from OMR 35 Plus Savings on Extra Baggage and Preferred Seating', '21 09, 2026', 'global-sale-35'),
  card('Oman Air and TasHeel Partner to Launch ‘Travel Now, Pay Later’', '8 09, 2026', 'tasheel'),
  card('Oman Air’s Global Sale Offers up to 20% off Fares Network- Wide', '3 02, 2026', 'global-sale-20'),
].join('');
const SEPTEMBER = release('Oman Air is making travel even more rewarding with the launch of its latest Global Sale. Up until 1 October 2026, travelers can enjoy fares starting from OMR 35 across the network.',
  'The offer is valid for travel between 1 November 2026 and 8 March 2027. As availability is limited, guests are encouraged to book early.');
const FEBRUARY = release('Oman Air has launched the first Global Sale of the year, offering savings of up to 20% on fares.',
  'Running from 3 to 12 February 2026, the promotion applies to both one-way and return bookings for travel between 12 April and 24 June 2026, giving guests the opportunity to plan.');
const FLASH = release('Oman Air has announced its latest 3-day flash sale, offering special fares from as low as OMR 79.', 'Valid for travel between 15 April and 30 June 2026, travellers can choose from popular destinations.');

describe('Oman Air sale announcements', () => {
  const day = key => Date.parse(`${key}T08:00:00Z`);

  it('are found by their title while they are recent', () => {
    expect(omanAirSalesIn(NEWS, oman, day('2026-09-25')).map(sale => sale.url)).toEqual(['https://services.omanair.com/PressRelease/global-sale-35']);
    expect(omanAirSalesIn(NEWS, oman, now)).toEqual([]);
    expect(() => omanAirSalesIn('<p>Moved</p>', oman, now)).toThrow('UNRECOGNISED_LISTING');
  });

  it('give the last booking day, not a travel day', () => {
    const [sale] = omanAirSalesIn(NEWS, oman, day('2026-09-25'));
    expect(parseOmanAirSale(SEPTEMBER, sale, oman, day('2026-09-25'))).toMatchObject({ title: 'Global Sale', benefit: 'Fares from OMR 35', bookBy: '2026-10-01', offsetMinutes: 240 });
    const [february] = omanAirSalesIn(NEWS, oman, day('2026-02-05'));
    expect(parseOmanAirSale(FEBRUARY, february, oman, day('2026-02-05'))).toMatchObject({ title: 'Global Sale', benefit: 'Up to 20% off', bookBy: '2026-02-12' });
    expect(parseOmanAirSale(FEBRUARY, february, oman, day('2026-02-13'))).toBeNull();
  });

  it('without a booking period are left out', () => {
    const sale = { url: 'https://services.omanair.com/PressRelease/flash', title: 'Oman Air Launches 3-Day Flash Sale with Fares Starting from OMR 79', published: Date.UTC(2026, 2, 31) };
    expect(parseOmanAirSale(FLASH, sale, oman, day('2026-03-31'))).toBeNull();
  });
});

describe('collected airline offers', () => {
  const read = async source => { if (source.id === 'oman-air') throw Error('HTTP_403'); return list(TILES); };
  const collect = (reader = read, time = now) => collectAirlineOffers(policy, reader, () => time);

  it('are taken from each airline by itself, and say what failed', async () => {
    const result = await collect();
    expect(result.offers).toHaveLength(1);
    expect(result.health).toMatchObject({ 'malaysia-airlines': { status: 'ok', offers: 1 }, 'oman-air': { status: 'unavailable', error: 'HTTP_403' } });
  });

  it('stay for a day when a page fails, and go when the page no longer lists them', async () => {
    const { offers } = await collect();
    const failed = await collect(async () => { throw Error('network'); });
    expect(failed.health['malaysia-airlines'].error).toBe('SOURCE_UNAVAILABLE');
    expect(mergeAirlineOffers(offers, failed, now + 6 * 3600000, policy)).toHaveLength(1);
    expect(mergeAirlineOffers(offers, failed, now + 25 * 3600000, policy)).toEqual([]);
    expect(mergeAirlineOffers(offers, await collect(async source => source.id === 'oman-air' ? NEWS : list([TILES[0]])), now, policy)).toEqual([]);
  });

  it('reach the tab through the published file, for the right cities, until the last day ends', async () => {
    const snapshot = JSON.parse(JSON.stringify(mergeRetailOffers({}, [], now, [], policy, [], { offers: [], health: {} }, await collect())));
    expect(retailSnapshotContent(snapshot)).toContain('time-for-merry-moments');
    const shown = (places, time) => airlineOffers(places, time, validateRetailSnapshot(snapshot, now).airlineOffers, []);
    expect(shown(['Chennai'], now)).toMatchObject([{ airline: { name: 'Malaysia Airlines' }, checkedOn: '2026-12-31', endsAt: Date.parse('2027-01-02T18:30:00Z') }]);
    expect(shown(['Muscat'], now)).toEqual([]);
    expect(shown(['Chennai'], Date.parse('2027-01-02T18:30:00Z'))).toEqual([]);
    // Files from before this change have no such list.
    expect(validateRetailSnapshot({ ...snapshot, airlineOffers: undefined }, now).airlineOffers).toEqual([]);
  });

  it('replace a check by hand of the same page', async () => {
    const { offers: [row] } = await collect();
    const byHand = [{ ...row, id: 'by-hand', title: 'Older', checkedAt: undefined, checkedOn: '2026-12-20' }];
    expect(airlineOffers(['Chennai'], now, [row], byHand).map(offer => offer.title)).toEqual(['Exciting year-end offers']);
    expect(airlineOffers(['Chennai'], now, [], byHand)).toHaveLength(1);
  });

  it('are refused with another host, airline or time zone, or without a day', async () => {
    const { offers: [row] } = await collect();
    expect(validateAirlineOffer(row, malaysia, now)).toEqual(row);
    for (const change of [{ url: 'https://example.org/a' }, { airline: 'oman-air' }, { bookBy: null }, { bookBy: '2027-02-30' }, { benefit: '' }, { checkedAt: now + 3600000 }])
      expect(validateAirlineOffer({ ...row, ...change }, malaysia, now), JSON.stringify(change)).toBeNull();
    expect(policy.airlineSources.every(source => findAirline(source.id) && !findAirline(source.id).linkOnly)).toBe(true);
  });
});
