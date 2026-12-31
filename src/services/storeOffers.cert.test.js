import { describe, expect, it } from 'vitest';
import policy from '../config/retailOfferSources.json';
import { collectStoreOffers, loadAllCards, mergeStoreOffers, parseCards, parseCover, parseCovers, readCovers } from '../../scripts/retail-offers/collectStoreOffers.mjs';
import { mergeRetailOffers } from '../../scripts/retail-offers/parseRetailOffers.mjs';
import { storeOfferUrl, retailSnapshotContent, validateStoreOffer } from '../utils/retailOfferContract.js';
import { retailOfferPlannerItem, selectRetailOffers, validateRetailSnapshot } from './retailOffers.js';
import { matchesOfferFilters } from './offerFilters.js';
import { retailEvidence } from '../data/observability/retailEvidence.js';

const now = Date.parse('2026-12-31T08:00:00Z');
const mall = policy.storeLists[0];
// The structure and words of the mall's page on 31 December 2026.
const card = ({ slug = 'aco', shop = 'ACO', until = '31/12/2026', text = '20% to 50% off on selected items' } = {}) => `<div>
  <div><a href="/en-om/city-centre-muscat/offers/${slug}"><img alt="${shop}" src="/logo.png"></a></div><div>Offer Until ${until}</div>
  <div><div><h4><a href="/en-om/city-centre-muscat/offers/${slug}">${shop}</a></h4></div><div><p>${text}</p></div>
  <a href="/en-om/city-centre-muscat/offers/${slug}">View Details</a></div></div>`;
const page = (...cards) => `<main><p>26 Offers</p><div>${cards.join('')}</div><button>Load More</button></main>`;
const CARDS = [card(), card({ slug: 'adidas', shop: 'Adidas', until: '30/12/2026' }),
  card({ slug: 'alix-avien-offer', shop: 'Alix Avien Offer', until: '31/01/2027' }),
  card({ slug: 'ahmed-al-maghribi-offers', shop: 'Ahmed Al Maghribi', text: 'Buy 2 get 1 free' })];
const read = (html = page(...CARDS), at = now) => parseCards(html, mall, at).rows;
const snapshotOf = (offers, at = now, previous = {}) => ({ ...mergeRetailOffers(previous, [], at, [mall.id], policy, [],
  { offers, health: { [mall.id]: { status: 'ok', checkedAt: at, offers: offers.length } } }), retailers: {} });

describe('dated offers from a mall’s own page', () => {
  it('reads shop, words, last day and link, and nothing from the pictures', () => {
    const rows = read();
    expect(rows.map(row => [row.shop, row.title, row.endDateKey])).toEqual([
      ['ACO', '20% to 50% off on selected items', '2026-12-31'],
      ['Alix Avien', '20% to 50% off on selected items', '2027-01-31'],
      ['Ahmed Al Maghribi', 'Buy 2 get 1 free', '2026-12-31']]);
    expect(rows[0]).toMatchObject({ kind: 'store', channel: 'offline', cities: ['Muscat'], retailer: 'City Centre Muscat',
      url: 'https://www.citycentremalls.com/en-om/city-centre-muscat/offers/aco', validUntil: Date.parse('2026-12-31T20:00:00Z') });
    expect(JSON.stringify(rows)).not.toContain('logo');
    expect(rows[0]).not.toHaveProperty('price');
  });

  it('drops an ended, undated, impossible or foreign offer without stopping', () => {
    const rows = read(page(card({ until: '31/02/2027' }), card({ slug: 'b', shop: 'Bee' }).replace('Offer Until 31/12/2026', ''),
      card({ slug: 'c', shop: 'Cee' }).replaceAll('/en-om/', 'https://evil.test/en-om/'), card({ slug: 'd', shop: 'Dee' })));
    expect(rows.map(row => row.shop)).toEqual(['Dee']);
    expect(storeOfferUrl('https://www.citycentremalls.com/en-ae/city-centre-ajman/offers/x', mall)).toBeNull();
    expect(storeOfferUrl('https://www.citycentremalls.com/en-om/city-centre-muscat/offers/../../x', mall)).toBeNull();
  });

  it('shows an offer once, also when it is read on two days or listed twice', () => {
    const tomorrow = now + 20 * 3600000;
    const first = snapshotOf(read());
    const long = page(CARDS[2]);
    const second = snapshotOf(read(long, tomorrow), tomorrow, first);
    expect(second.storeOffers).toHaveLength(1);
    expect(second.storeOffers[0].id).toBe(first.storeOffers.find(row => row.shop === 'Alix Avien').id);
    expect(second.storeOffers[0].checkedAt).toBe(tomorrow);
    expect(read(page(card(), card({ slug: 'aco-2' })))).toHaveLength(1);
  });

  it('takes the newest words, removes withdrawn offers, and keeps the last list while the mall is unreachable', () => {
    const first = read();
    const changed = read(page(card({ text: '60% off' })), now + 3600000);
    const ok = { [mall.id]: { status: 'ok' } };
    expect(mergeStoreOffers(first, { offers: changed, health: ok }, now + 3600000, policy).map(row => row.title)).toEqual(['60% off']);
    expect(mergeStoreOffers(first, { offers: [], health: { [mall.id]: { status: 'empty' } } }, now, policy)).toEqual([]);
    expect(mergeStoreOffers(first, { offers: [], health: { [mall.id]: { status: 'unavailable' } } }, now, policy)).toHaveLength(3);
    expect(mergeStoreOffers(first, {}, now + 25 * 3600000, policy)).toEqual([]);
  });

  it('ends at midnight in Muscat', () => {
    const rows = at => selectRetailOffers(snapshotOf(read()), { locations: ['Muscat'], channel: 'offline', now: Date.parse(at) }).map(row => row.shop);
    expect(rows('2026-12-31T19:59:00Z')).toContain('ACO');
    expect(rows('2026-12-31T20:00:00Z')).toEqual(['Alix Avien']);
  });

  it('shows in Muscat, in store, and under both shop types', () => {
    const snapshot = snapshotOf(read());
    expect(selectRetailOffers(snapshot, { locations: ['Chennai'], channel: 'offline', now })).toEqual([]);
    expect(selectRetailOffers(snapshot, { locations: ['Muscat'], channel: 'online', now })).toEqual([]);
    const [row] = snapshot.storeOffers;
    const shows = change => matchesOfferFilters(row, { type: 'all', store: 'all', category: 'all', ...change });
    expect([shows({ type: 'stores' }), shows({ type: 'style' }), shows({ type: 'food' }), shows({ store: mall.id }), shows({ store: 'lulu-oman' })])
      .toEqual([true, true, false, true, false]);
    expect(retailOfferPlannerItem(row)).toMatchObject({ title: 'ACO: 20% to 50% off on selected items', source: 'City Centre Muscat', expiryAt: row.validUntil });
  });

  it('checks every published row again', () => {
    const [row] = read();
    expect(validateStoreOffer(row, mall, now)).toEqual(row);
    for (const change of [{ endDateKey: '2027-01-05' }, { validUntil: row.validUntil + 1 }, { retailerId: 'other' }, { shop: '' }, { url: 'https://example.org/' }, { checkedAt: now - 90000000 }])
      expect(validateStoreOffer({ ...row, ...change }, mall, now), JSON.stringify(change)).toBeNull();
    expect(() => validateRetailSnapshot({ ...snapshotOf([]), storeOffers: 'x' }, now)).toThrow(/Store offer update/);
    // Snapshots from before this change still load.
    const { storeOffers: _storeOffers, ...older } = snapshotOf([]);
    expect(validateRetailSnapshot(older, now).storeOffers).toEqual([]);
    expect(retailSnapshotContent({ items: [], flyers: [] })).toBe('{"items":[],"flyers":[]}');
  });

  it('reports a blocked, changed or empty page for what it is', async () => {
    const health = async html => (await collectStoreOffers(policy, async () => { if (html instanceof Error) throw html; return html; }, () => now)).health[mall.id];
    expect(await health(page(...CARDS))).toMatchObject({ status: 'ok', offers: 3 });
    expect(await health('<p>0 Offers</p>')).toMatchObject({ status: 'empty' });
    expect(await health('<p>New design</p>')).toMatchObject({ status: 'unavailable', error: 'UNRECOGNISED_LISTING' });
    expect(await health('<p>Verify you are human</p>')).toMatchObject({ status: 'unavailable', error: 'ACCESS_BLOCKED' });
    expect(await health(Error('HTTP_403'))).toMatchObject({ status: 'unavailable', error: 'HTTP_403' });
    expect(await health(Error('locator /home/me failed'))).toMatchObject({ error: 'SOURCE_UNAVAILABLE' });
  });

  it('is part of the coverage evidence', () => {
    const offers = read();
    const snapshot = { ...snapshotOf(offers), retailers: { [mall.id]: { channels: { offline: { status: 'ok', checkedAt: now, offers: offers.length } } } } };
    expect(retailEvidence(snapshot, policy, now).channels.find(row => row.scopeId === `${mall.id}:offline`)).toMatchObject({ outcome: 'success', coverage: 'full' });
  });

  it('presses Load More until the list stops growing', async () => {
    let shown = 4, presses = 0, ready = false;
    const fake = { getByText: () => ({ first: () => ({ waitFor: async () => {} }) }), content: async () => String(shown),
      locator: () => ({ count: async () => shown }),
      // The first press comes before the page listens.
      getByRole: () => ({ count: async () => 1, first: () => ({ dispatchEvent: async () => { presses++; if (ready) shown = Math.min(26, shown + 4); ready = true; } }) }),
      waitForFunction: async (_test, [, before]) => { if (shown <= before) throw Error('timeout'); } };
    expect(await loadAllCards(fake, 60)).toBe('26');
    expect(presses).toBe(10);
  });
});

const lulu = policy.storeLists.find(list => list.reader === 'covers');
// What tesseract read on LuLu Oman's covers on 31 December 2026: one row per line, each word with its certainty.
const words = (...lines) => ['level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
  ...lines.flatMap(([text, sure = 95], line) => text.split(' ').map((word, i) => `5\t1\t1\t1\t${line + 1}\t${i + 1}\t0\t0\t9\t9\t${[sure].flat()[i] ?? 95}\t${word}`))].join('\n');
const COVERS = [
  ['002539577036daace3510', words(['50% Off'], ['Chocolates & Wafer Rolls'], ['*Selected Outlets only'], ['Only on 31 December 2026'])],
  ['002539577bbdf7511ccbe', words(['Big Value Days'], ['Until 6 January 2027'])],
  ['00253957736837b2a639e', words(['End of Year'], ['Big Bang Deals'], ['Until 2 January 2027'])],
  ['0025395777031789c28aa', words(['LuLu Deals'], ['Until 2 January 2027'], ['icy, ee', [14, 28]])],
].map(([id, tsv]) => ({ url: lulu.linkPrefix + id, tsv }));

describe('in-store flyers on a shop’s own page', () => {
  it('reads title, last day and branch note from the covers', () => {
    const { rows, unread } = parseCovers(COVERS, lulu, now);
    expect(unread).toBe(0);
    expect(rows.map(row => [row.title, row.note, row.endDateKey])).toEqual([
      ['50% Off Chocolates & Wafer Rolls', 'Selected Outlets only', '2026-12-31'],
      ['Big Value Days', null, '2027-01-06'], ['End of Year Big Bang Deals', null, '2027-01-02'], ['LuLu Deals', null, '2027-01-02']]);
    expect(rows[0]).toMatchObject({ retailerId: 'lulu-oman', shop: 'LuLu Oman', channel: 'offline', cities: ['Muscat'], url: `${lulu.linkPrefix}002539577036daace3510` });
    const [chocolate, value] = rows;
    const types = row => ['stores', 'style'].filter(type => matchesOfferFilters(row, { type, store: 'lulu-oman', category: 'all' }));
    expect([types(chocolate), types(value)]).toEqual([['stores'], ['stores']]);
  });

  it('shows no words it was unsure of, and nothing without a sure date', () => {
    // A wider picture really gave "20% OTT" for "50% Off", with 83 and 85.
    const unsure = parseCover(words(['20% OTT', [83, 85]], ['Chocolates & Wafer Rolls'], ['Only on 31 December 2026']), now, 240);
    expect(unsure).toMatchObject({ title: 'Chocolates & Wafer Rolls', endDateKey: '2026-12-31' });
    expect(parseCover(words(['Tech Deals'], ['Until 2 January 2027', [96, 40, 96, 96]]), now, 240)).toBeNull();
    expect(parseCover(words(['Tech Deals'], ['Until 2 January 2077']), now, 240)).toBeNull();
    expect(parseCover(words(['Tech Deals']), now, 240)).toBeNull();
    expect(parseCover(words(['Tech Deals', 50], ['Until2 January 2027']), now, 240)).toEqual({ title: 'In-store flyer', note: null, endDateKey: '2027-01-02' });
  });

  it('says when some or all flyers could not be read', async () => {
    const health = async covers => (await collectStoreOffers(policy, async list => { if (list !== lulu) throw Error('HTTP_500'); return covers; }, () => now)).health[lulu.id];
    expect(await health(COVERS)).toMatchObject({ status: 'ok', offers: 4 });
    expect(await health([...COVERS, { url: `${lulu.linkPrefix}a1`, tsv: '' }])).toMatchObject({ status: 'partial', offers: 4, unread: 1 });
    expect(await health([{ url: `${lulu.linkPrefix}a1`, tsv: '' }])).toMatchObject({ status: 'unavailable', error: 'UNREADABLE_FLYERS' });
    expect(await health([])).toMatchObject({ status: 'unavailable', error: 'UNRECOGNISED_LISTING' });
    expect(await health([{ ...COVERS[0], url: 'https://evil.test/lulu/read/a1' }])).toMatchObject({ status: 'unavailable' });
  });

  it('looks at the caption only, and waits for a cover that is still loading', async () => {
    const clips = [];
    const link = { getAttribute: async () => COVERS[1].url, evaluate: async () => {}, boundingBox: async () => ({ x: 100, y: 0, width: 300, height: 500 }) };
    const page = { waitForTimeout: async () => {}, screenshot: async ({ clip }) => { clips.push(clip); return 'picture'; },
      locator: () => ({ first: () => ({ waitFor: async () => {} }), count: async () => 1, nth: () => link }) };
    const readings = ['', COVERS[1].tsv];
    expect(await readCovers(page, lulu, 60, async () => readings.shift())).toEqual([COVERS[1]]);
    expect(clips).toHaveLength(2);
    expect(clips[0].x).toBeCloseTo(121); expect(clips[0].y).toBeCloseTo(341); expect(clips[0].height).toBeCloseTo(79);
  });

  it('counts as the shop’s in-store channel beside its online prices', () => {
    const { rows } = parseCovers(COVERS, lulu, now);
    const snapshot = { ...mergeRetailOffers({}, [], now, ['lulu-oman'], policy, [], { offers: rows, health: {} }),
      retailers: { 'lulu-oman': { status: 'ok', checkedAt: now, offers: 0, channels: { offline: { status: 'ok', checkedAt: now, offers: rows.length } } } } };
    const channels = retailEvidence(snapshot, policy, now).channels.filter(row => row.scopeId === 'lulu-oman:offline');
    expect(channels).toHaveLength(1);
    expect(channels[0]).toMatchObject({ outcome: 'success', coverage: 'full' });
  });
});
