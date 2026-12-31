import { createHash } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { storeOfferUrl, uniqueStoreOffers, validateStoreOffer } from '../../src/utils/retailOfferContract.js';
import { endOfDay, offerEnd } from '../../src/utils/offerText.js';

const HOUR = 3600000;
const DAY = 24 * HOUR;
const clean = value => String(value || '').replace(/\s+/g, ' ').trim();

// Pictures and logos belong to the shops and are not taken: words, last day and link only.
function toRow({ url, shop, title, note, endDateKey }, list, checkedAt) {
  const validUntil = endOfDay(endDateKey, list.offsetMinutes);
  return validateStoreOffer({ id: `store-${createHash('sha256').update(`${list.id}|${url}`).digest('hex').slice(0, 20)}`, kind: 'store', retailerId: list.id,
    shop, title, note, url, checkedAt, endDateKey, validUntil, expiresAt: Math.min(validUntil, checkedAt + DAY) }, list, checkedAt);
}

// ── A mall's page: one card per shop, in plain text ──────────────────────────
const LAST_DAY = /\bOffer Until\s+\d{1,2}\/\d{1,2}\/\d{4}\b/i;

export function parseCards(html, list, checkedAt) {
  const dom = new JSDOM(html, { url: list.url, virtualConsole: new VirtualConsole() });
  try {
    const rows = [];
    for (const heading of dom.window.document.querySelectorAll('h4')) {
      const url = storeOfferUrl(heading.querySelector('a[href]')?.href, list);
      if (!url) continue;
      // The card is the closest box that holds the date. A box with a second offer is the list, not the card.
      let card = heading.parentElement;
      while (card && !LAST_DAY.test(card.textContent)) card = card.parentElement;
      if (!card || new Set([...card.querySelectorAll('h4 a[href]')].map(link => storeOfferUrl(link.href, list))).size !== 1) continue;
      const end = offerEnd(card.textContent.match(LAST_DAY)[0], checkedAt, list.offsetMinutes);
      const row = end && toRow({ url, shop: clean(heading.textContent).replace(/\s+offers?$/i, ''), title: clean(card.querySelector('p')?.textContent),
        endDateKey: end.endDateKey }, list, checkedAt);
      if (row) rows.push(row);
    }
    // A changed page looks empty. Only a page that still names the list can say that nothing is on.
    if (!rows.length && /verify you are human|robot check|you have been blocked/i.test(html)) throw Error('ACCESS_BLOCKED');
    if (!rows.length && !/\b\d+ Offers?\b/i.test(html)) throw Error('UNRECOGNISED_LISTING');
    return { rows: uniqueStoreOffers(rows), unread: 0 };
  } finally { dom.window.close(); }
}

const CARDS = 'h4 a[href]';
/** Presses "Load More" until the list stops growing, and returns the page. */
export async function loadAllCards(page, limit) {
  await page.getByText(LAST_DAY).first().waitFor({ timeout: 15000 }).catch(() => {});
  // A press can come before the page is ready for it, so one without effect is repeated.
  for (let count = await page.locator(CARDS).count(), misses = 0; count < limit && misses < 3;) {
    const more = page.getByRole('button', { name: 'Load More', exact: true });
    if (!await more.count()) break;
    // The cookie notice stays unanswered and can lie over the button.
    await more.first().dispatchEvent('click').catch(() => {});
    const grew = await page.waitForFunction(([cards, before]) => document.querySelectorAll(cards).length > before, [CARDS, count], { timeout: 4000 })
      .then(() => true, () => false);
    misses = grew ? 0 : misses + 1;
    count = await page.locator(CARDS).count();
  }
  return page.content();
}

// ── A shop's flyer page: the title and last day are printed on each cover ────
// Where the words stand on a cover, as parts of its width and height.
const CAPTION = { x: .07, y: .682, width: .86, height: .158 };
// On the real covers every right word scored 90 or more, and "20% OTT" for "50% Off" 83.
const SURE = 88;
const FLYER_DAYS = 120;

/** Title, note and last day from the words tesseract read, or null when it was not sure of the date. */
export function parseCover(tsv, checkedAt, offsetMinutes) {
  const lines = new Map();
  for (const entry of String(tsv).split('\n').slice(1)) {
    const [level, page, block, paragraph, line, , , , , , sure, word] = entry.split('\t');
    if (level !== '5' || !word?.trim()) continue;
    const key = [page, block, paragraph, line].join('.');
    lines.set(key, [...lines.get(key) || [], { word: word.trim(), sure: Number(sure) }]);
  }
  // A line with one unsure word is left out whole: half a discount is worse than none.
  const text = [...lines.values()].filter(words => words.every(row => row.sure >= SURE)).map(words => words.map(row => row.word).join(' '));
  const dated = text.findIndex(line => /^(?:until|only on)\s*\d/i.test(line));
  const end = dated >= 0 && offerEnd(text[dated], checkedAt, offsetMinutes);
  if (!end || endOfDay(end.endDateKey, offsetMinutes) > checkedAt + FLYER_DAYS * DAY) return null;
  const above = text.slice(0, dated);
  const note = above.find(line => line.startsWith('*'))?.replace(/^\*\s*/, '') || null;
  return { title: above.filter(line => !line.startsWith('*')).join(' ') || 'In-store flyer', note, endDateKey: end.endDateKey };
}

export function parseCovers(covers, list, checkedAt) {
  const rows = [];
  let unread = 0;
  for (const { url, tsv } of covers) {
    const words = storeOfferUrl(url, list) && parseCover(tsv, checkedAt, list.offsetMinutes);
    if (!words) { unread++; continue; }
    const row = toRow({ url: storeOfferUrl(url, list), shop: list.name, ...words }, list, checkedAt);
    // A flyer that ended yesterday was read well; it is just over.
    if (row) rows.push(row);
  }
  if (!covers.length) throw Error('UNRECOGNISED_LISTING');
  if (unread === covers.length) throw Error('UNREADABLE_FLYERS');
  return { rows: uniqueStoreOffers(rows), unread };
}

/** The words on each flyer cover of the page. `readWords` turns a picture into tesseract's word table. */
export async function readCovers(page, list, limit, readWords) {
  const links = page.locator(`a[href^="${list.linkPrefix}"]`);
  await links.first().waitFor({ timeout: 15000 }).catch(() => {});
  const covers = [];
  for (let i = 0, count = Math.min(limit, await links.count()); i < count; i++) {
    const link = links.nth(i);
    const url = await link.getAttribute('href');
    await link.evaluate(node => node.scrollIntoView({ block: 'center' }));
    let tsv = '';
    // Covers load as they come into view.
    for (let attempt = 0; attempt < 4 && !parseCover(tsv, Date.now(), list.offsetMinutes); attempt++) {
      await page.waitForTimeout(attempt ? 1500 : 500);
      const box = await link.boundingBox();
      if (!box) break;
      tsv = await readWords(await page.screenshot({ clip: { x: box.x + box.width * CAPTION.x, y: box.y + box.height * CAPTION.y,
        width: box.width * CAPTION.width, height: box.height * CAPTION.height } }));
    }
    covers.push({ url, tsv });
  }
  return covers;
}

// ── Both ─────────────────────────────────────────────────────────────────────
const byEnd = (a, b) => a.validUntil - b.validUntil || a.id.localeCompare(b.id);

export function mergeStoreOffers(previous = [], { offers = [], health = {} } = {}, now, policy) {
  // A page that was read again replaces its older list, so a withdrawn offer goes.
  const unread = row => !['ok', 'empty', 'partial'].includes(health[row?.retailerId]?.status);
  const rows = [...previous.filter(unread), ...offers]
    .map(row => validateStoreOffer(row, policy.storeLists.find(list => list.id === row?.retailerId), now, policy.freshHours)).filter(Boolean);
  return policy.storeLists.flatMap(list => uniqueStoreOffers(rows.filter(row => row.retailerId === list.id)).sort(byEnd).slice(0, policy.maxOffersPerStoreList));
}

export async function collectStoreOffers(policy, readPage, now = Date.now) {
  const offers = [];
  const health = {};
  for (const list of policy.storeLists) {
    const checkedAt = now();
    try {
      const { rows, unread } = (list.reader === 'covers' ? parseCovers : parseCards)(await readPage(list), list, checkedAt);
      offers.push(...rows);
      health[list.id] = { status: unread ? 'partial' : rows.length ? 'ok' : 'empty', checkedAt, offers: rows.length, ...(unread ? { unread } : {}) };
    } catch (error) {
      const code = String(error?.message || '');
      health[list.id] = { status: 'unavailable', checkedAt, offers: 0,
        error: /^(HTTP_\d{3}|[A-Z]+(?:_[A-Z]+)+)$/.test(code) ? code : 'SOURCE_UNAVAILABLE' };
    }
  }
  return { offers, health };
}
