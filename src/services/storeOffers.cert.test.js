import { describe, expect, it } from 'vitest';
import policy from '../config/retailOfferSources.json';
import checked from '../config/checkedStoreOffers.json';
import { collectStoreOffers, coversIn, mergeStoreOffers, parseCover, parseCovers, parseProducts } from '../../scripts/retail-offers/collectStoreOffers.mjs';
import { mergeRetailOffers } from '../../scripts/retail-offers/parseRetailOffers.mjs';
import { retailSnapshotContent, storeOfferUrl, validateStoreOffer } from '../utils/retailOfferContract.js';
import { retailOfferPlannerItem, selectRetailOffers, validateRetailSnapshot } from './retailOffers.js';
import { checkedStoreOffers } from './checkedStoreOffers.js';
import { matchesOfferFilters } from './offerFilters.js';
import { retailEvidence } from '../data/observability/retailEvidence.js';

const now = Date.parse('2026-12-31T08:00:00Z');
const lulu = policy.storeLists[0];
// What tesseract read on LuLu Oman's covers on 31 December 2026: one row per line, each word with its certainty.
const HEAD = 'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
const words = (...lines) => [HEAD, '1\t1\t0\t0\t0\t0\t0\t0\t828\t1336\t-1\t', ...lines.flatMap(([text, sure = 95, at = .74], line) => text.split(' ').map((word, i) =>
  `5\t1\t${line + 1}\t1\t1\t${i + 1}\t0\t${Math.round(1336 * (at + line * .025))}\t9\t9\t${[sure].flat()[i] ?? 95}\t${word}`))].join('\n');
const COVERS = [
  ['002539577036daace3510', words(['50% Off'], ['Chocolates & Wafer Rolls'], ['*Selected Outlets only'], ['Only on 31 December 2026'])],
  ['002539577bbdf7511ccbe', words(['Big Value Days'], ['Until 6 January 2027'])],
  ['00253957736837b2a639e', words(['End of Year'], ['Big Bang Deals'], ['Until 2 January 2027'])],
  ['0025395777031789c28aa', words(['24 Dec 2026 - 2 Jan 2027', 96, .1], ['LuLu Deals'], ['Until 2 January 2027'], ['View Offers', 96, .82])],
].map(([id, tsv]) => ({ url: lulu.linkPrefix + id, tsv }));

const read = (covers = COVERS, at = now) => parseCovers(covers, lulu, at).rows;
const snapshotOf = (offers, at = now, previous = {}) => ({ ...mergeRetailOffers(previous, [], at, [lulu.id], policy, [],
  { offers, health: { [lulu.id]: { status: 'ok', checkedAt: at, offers: offers.length } } }), retailers: {} });
const lulus = (snapshot, options) => selectRetailOffers(snapshot, { locations: ['Muscat'], channel: 'offline', now, retailerId: 'lulu-oman', ...options }).map(row => row.title);

describe('in-store flyers on a shop’s own page', () => {
  it('shows an offer once, also when it is read on two days or listed twice', () => {
    const tomorrow = now + 20 * 3600000;
    const first = snapshotOf(read());
    const second = snapshotOf(read([COVERS[1]], tomorrow), tomorrow, first);
    expect(second.storeOffers).toHaveLength(1);
    expect(second.storeOffers[0].id).toBe(first.storeOffers.find(row => row.title === 'Big Value Days').id);
    expect(second.storeOffers[0].checkedAt).toBe(tomorrow);
    expect(read([COVERS[1], { ...COVERS[1], url: `${COVERS[1].url}a` }])).toHaveLength(1);
  });

  it('removes withdrawn offers, and keeps the last list for a day while the page is unreachable', () => {
    const first = read();
    const merge = (status, offers = [], at = now) => mergeStoreOffers(first, { offers, health: { [lulu.id]: { status } } }, at, policy);
    expect(merge('ok', read([COVERS[1]])).map(row => row.title)).toEqual(['Big Value Days']);
    expect(merge('empty')).toEqual([]);
    expect(merge('unavailable')).toHaveLength(4);
    expect(merge('unavailable', [], now + 25 * 3600000)).toEqual([]);
  });

  it('ends at midnight in Muscat, and shows in store in Muscat only', () => {
    const snapshot = snapshotOf(read());
    const chocolate = '50% Off Chocolates & Wafer Rolls';
    expect(lulus(snapshot, { now: Date.parse('2026-12-31T19:59:00Z') })).toContain(chocolate);
    expect(lulus(snapshot, { now: Date.parse('2026-12-31T20:00:00Z') })).not.toContain(chocolate);
    expect(lulus(snapshot, { locations: ['Chennai'] })).toEqual([]);
    expect(lulus(snapshot, { channel: 'online' })).toEqual([]);
    expect(retailOfferPlannerItem(snapshot.storeOffers[0])).toMatchObject({ title: `LuLu Oman: ${chocolate}`, source: 'LuLu Oman' });
  });

  it('checks every published row again', () => {
    const [row] = read();
    expect(validateStoreOffer(row, lulu, now)).toEqual(row);
    for (const change of [{ endDateKey: '2027-01-05' }, { validUntil: row.validUntil + 1 }, { retailerId: 'other' }, { shop: '' }, { url: 'https://example.org/' }, { checkedAt: now - 90000000 }])
      expect(validateStoreOffer({ ...row, ...change }, lulu, now), JSON.stringify(change)).toBeNull();
    expect(storeOfferUrl('https://www.calameo.com/other/read/a1', lulu)).toBeNull();
    expect(storeOfferUrl(`${lulu.linkPrefix}../../x`, lulu)).toBeNull();
    expect(() => validateRetailSnapshot({ ...snapshotOf([]), storeOffers: 'x' }, now)).toThrow(/Store offer update/);
    // Snapshots from before this change still load.
    const { storeOffers: _storeOffers, ...older } = snapshotOf([]);
    expect(validateRetailSnapshot(older, now).storeOffers).toEqual([]);
    expect(retailSnapshotContent({ items: [], flyers: [] })).toBe('{"items":[],"flyers":[]}');
  });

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

  it('keeps a condition out of the title, also when its star was not read', () => {
    const cover = (...lines) => parseCover(words(...lines.map(line => [line]), ['Only on 31 December 2026']), now, 240);
    // Published on 31 December 2026 as "50% Off Chocolates & Wafer Rolls Selected Outlets only".
    const chocolate = { title: '50% Off Chocolates & Wafer Rolls', note: 'Selected Outlets only' };
    expect(cover('50% Off', 'Chocolates & Wafer Rolls', 'Selected Outlets only')).toMatchObject(chocolate);
    expect(cover('50% Off', 'Chocolates & Wafer Rolls *Selected Outlets only')).toMatchObject(chocolate);
    expect(cover('Tech Deals', 'Available in selected stores', 'While stocks last')).toMatchObject({ title: 'Tech Deals', note: 'Available in selected stores; While stocks last' });
    expect(cover('Tech Deals', '*Terms & Conditions apply')).toMatchObject({ title: 'Tech Deals', note: 'Terms & Conditions apply' });
    // These words are the offer itself.
    for (const title of ['Up to 50% Off Selected Items', 'Store Opening Deals', 'Outlet Sale', 'Selected Stores Festival'])
      expect(cover(title)).toMatchObject({ title, note: null });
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
    const health = async covers => (await collectStoreOffers(policy, async () => { if (covers instanceof Error) throw covers; return covers; }, () => now)).health[lulu.id];
    expect(await health(COVERS)).toMatchObject({ status: 'ok', offers: 4 });
    expect(await health([...COVERS, { url: `${lulu.linkPrefix}a1`, tsv: '' }])).toMatchObject({ status: 'partial', offers: 4, unread: 1 });
    expect(await health([{ url: `${lulu.linkPrefix}a1`, tsv: '' }])).toMatchObject({ status: 'unavailable', error: 'UNREADABLE_FLYERS' });
    expect(await health(Error('HTTP_403'))).toMatchObject({ status: 'unavailable', error: 'HTTP_403' });
    expect(await health(Error('spawn /home/me failed'))).toMatchObject({ error: 'SOURCE_UNAVAILABLE' });
    expect(await health([])).toMatchObject({ status: 'unavailable', error: 'UNRECOGNISED_LISTING' });
    expect(await health([{ ...COVERS[0], url: 'https://evil.test/lulu/read/a1' }])).toMatchObject({ status: 'unavailable' });
  });

  it('finds the link and the cover of each flyer, and only pictures from the shop’s own host', () => {
    // The page's own markup on 31 December 2026.
    const flyer = (link, picture) => `<a href="${link}"><div><img alt="" loading="lazy" srcSet="${picture}_size828_cropCenter.jpg 1x, ${picture}_size1920_cropCenter.jpg 2x" src="${picture}_size1920_cropCenter.jpg"/></div><h2></h2></a>`;
    const picture = 'https://bf1af2.akinoncloudcdn.com/cms/2026/12/31/f478a493-70e1-4a61-a7f4-1037d6190e92';
    const html = flyer(COVERS[0].url, picture) + flyer(COVERS[0].url, picture) + flyer(COVERS[1].url, 'https://evil.test/a')
      + flyer(COVERS[2].url, 'http://bf1af2.akinoncloudcdn.com/a') + flyer('https://www.calameo.com/other/read/a1', picture) + `<a href="${COVERS[3].url}">no picture</a>`;
    expect(coversIn(html, lulu)).toEqual([{ url: COVERS[0].url, image: `${picture}_size828_cropCenter.jpg`, wide: `${picture}_size1920_cropCenter.jpg` }]);
  });

  it('names the products on a cover, and leaves out sizes it read wrongly and the small print', () => {
    // Words, places and confidences that tesseract gave for three real covers on 31 December 2026.
    const lines = [[210, 1821, 'Nirapara 93 Palakkadan 92 Matta 97 Rice 93 Skg 88'], [597, 1821, 'Zeina 97 Whole 95 Chicken 93 2xN00gm 38'], [1370, 1760, 'Tide 97 Washing 96 Powder 93 4Kg 90 Assorted 96'],
      [436, 1871, '*Product 90 images 97 are 94 for 97 illustrative 92 purpose 92'], [226, 2083, 'EARN 93 POINTS 92'], [984, 1272, 'Dana 97 Specialty 97 Eggs 97 30\'s 78'], [982, 1294, 'Assorted 97 per 97 pack 96'],
      [204, 1486, 'Kids 97 Motor 95 Jee; 56 Bee 31'], [1442, 1538, 'The 96 ultimate 96 Pro. 96'], [622, 796, '24 97 Dec 95 2026 93'], [247, 736, 'DIGITAL 93 ELECTRONICS 93']];
    const words = lines.flatMap(([left, top, text], line) => text.match(/\S+ \d+(?= |$)/g).map((entry, word) => { const [name, sure] = entry.split(' '); return [5, 1, line, 1, 1, word, left + word * 90, top, 80, 19, sure, name].join('\t'); }));
    const tsv = ['level', ['1', 1, 0, 0, 0, 0, 0, 0, 1920, 3097, -1, ''].join('\t'), ...words].join('\n');
    expect(parseProducts(tsv)).toEqual(['Dana Specialty Eggs Assorted per pack', 'Tide Washing Powder 4Kg Assorted', 'Nirapara Palakkadan Matta Rice', 'Zeina Whole Chicken']);
    expect(parseProducts('')).toEqual([]);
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

describe('offers read by hand, for shops whose site does not answer the collector', () => {
  const rows = (at = now) => checkedStoreOffers(at);

  it('shows shop, words, last day and check date, in store in Muscat', () => {
    expect(rows()).toHaveLength(checked.lists.flatMap(list => list.offers).length);
    expect(rows().find(row => row.shop === 'Okaidi')).toMatchObject({ kind: 'store', retailer: 'City Centre Muscat', title: 'Sale 25% to 50% on selected items', endDateKey: '2027-02-28', checkedOn: '2026-12-31' });
    const ids = selectRetailOffers(snapshotOf([]), { locations: ['Muscat'], channel: 'offline', now }).map(row => row.retailerId);
    expect(new Set(ids)).toEqual(new Set(['city-centre-muscat', 'extra-oman']));
    expect(selectRetailOffers(snapshotOf([]), { locations: ['Chennai'], channel: 'offline', now })).toEqual([]);
  });

  it('puts a mall under both shop types, and a shop under its own', () => {
    const types = id => ['stores', 'style', 'food'].filter(type => matchesOfferFilters(rows().find(row => row.retailerId === id), { type, store: id, category: 'all' }));
    expect([types('city-centre-muscat'), types('extra-oman')]).toEqual([['stores', 'style'], ['style']]);
  });

  it('goes after its last day, and a month after the check at the latest', () => {
    const shops = at => rows(Date.parse(at)).map(row => row.shop);
    expect(shops('2027-01-02T19:59:00Z')).toContain('Next');
    expect(shops('2027-01-02T20:00:00Z')).not.toContain('Next');
    expect(shops('2027-01-30T12:00:00Z')).toContain('Crocs');
    expect(shops('2027-02-01T00:00:00Z')).toEqual([]);
    expect(shops('2026-12-29T00:00:00Z')).toEqual([]);
  });

  it('has only cover prices whose printed saving fits both prices', () => {
    const { note, ...covers } = checked.covers;
    expect(note).toBeTruthy();
    for (const [url, { items }] of Object.entries(covers)) {
      expect(storeOfferUrl(url, policy.storeLists[0])).toBe(url);
      for (const { name, price, was, save } of items) {
        expect(price > 0 && (!was || was > price), name).toBe(true);
        if (save) expect((1 - price / was) * 100, name).toBeCloseTo(save, 2);
      }
    }
  });

  it('is complete, dated and on the shop’s own site', () => {
    for (const list of checked.lists) for (const row of list.offers) {
      expect(new URL(row.url).host).toBe(new URL(list.url).host);
      expect(row.lastDay >= list.checkedOn && /^\d{4}-\d{2}-\d{2}$/.test(row.lastDay), row.title).toBe(true);
    }
    expect(new Set(rows().map(row => row.id)).size).toBe(rows().length);
  });
});
