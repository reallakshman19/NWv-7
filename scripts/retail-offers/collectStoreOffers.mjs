import { createHash } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { storeOfferUrl, uniqueStoreOffers, validateStoreOffer } from '../../src/utils/retailOfferContract.js';
import { endOfDay, offerEnd } from '../../src/utils/offerText.js';

const HOUR = 3600000;
const DAY = 24 * HOUR;

// Pictures and logos belong to the shops and are not taken: words, last day and link only.
function toRow({ url, shop, title, note, endDateKey }, list, checkedAt) {
  const validUntil = endOfDay(endDateKey, list.offsetMinutes);
  return validateStoreOffer({ id: `store-${createHash('sha256').update(`${list.id}|${url}`).digest('hex').slice(0, 20)}`, kind: 'store', retailerId: list.id,
    shop, title, note, url, checkedAt, endDateKey, validUntil, expiresAt: Math.min(validUntil, checkedAt + DAY) }, list, checkedAt);
}

// The title and last day are printed on each flyer cover, in the picture.
// They stand below the flyer's own front page, which has other dates and prices.
const CAPTION = { from: .7, to: .88 };
// On the real covers every right word scored 90 or more, and "20% OTT" for "50% Off" 83.
const SURE = 88;
const FLYER_DAYS = 120;
// Where or how long an offer holds. The cover marks it with a small "*", which
// tesseract often misses, so the words themselves have to say it too.
const CONDITION = /(?:^|\s+)\W*((?:(?:only|valid|available)\s+)?(?:(?:at|in)\s+)?(?:selected|select|participating)\s+(?:outlets?|stores?|branch(?:es)?|hypermarkets?|locations?)(?:\s+only)?|(?:while|until)\s+stocks?\s+lasts?|(?:terms\s*(?:&|and)\s*conditions|t\s*&\s*cs?|conditions)\s+apply)\W*$/i;

/** Splits a caption line into the offer's own words and its condition. */
function splitCondition(line) {
  if (line.startsWith('*')) return ['', line.replace(/^\*\s*/, '')];
  const match = line.match(CONDITION);
  return match ? [line.slice(0, match.index).trim(), match[1]] : [line, ''];
}

/** Link and cover picture of each flyer on the page. */
export function coversIn(html, list) {
  const dom = new JSDOM(html, { url: list.url, virtualConsole: new VirtualConsole() });
  try {
    const covers = new Map();
    for (const link of dom.window.document.querySelectorAll('a[href]')) {
      const url = storeOfferUrl(link.href, list);
      const picture = link.querySelector('img');
      // The first size is the smaller one, and large enough to read.
      const image = picture && URL.parse((picture.srcset || picture.src).trim().split(/\s/)[0], list.url);
      if (url && image?.protocol === 'https:' && image.host === list.pictureHost) covers.set(url, { url, image: image.href });
    }
    return [...covers.values()];
  } finally { dom.window.close(); }
}

/** Title, note and last day from the words tesseract read, or null when it was not sure of the date. */
export function parseCover(tsv, checkedAt, offsetMinutes) {
  const lines = new Map();
  let height = 0;
  for (const entry of String(tsv).split('\n').slice(1)) {
    const [level, page, block, paragraph, line, , , top, , tall, sure, word] = entry.split('\t');
    if (level === '1') height = Number(tall);
    if (level !== '5' || !word?.trim() || top < height * CAPTION.from || top > height * CAPTION.to) continue;
    const key = [page, block, paragraph, line].join('.');
    lines.set(key, [...lines.get(key) || [], { word: word.trim(), sure: Number(sure), top: Number(top) }]);
  }
  // A line with one unsure word is left out whole: half a discount is worse than none.
  const text = [...lines.values()].filter(words => words.every(row => row.sure >= SURE)).sort((a, b) => a[0].top - b[0].top)
    .map(words => words.map(row => row.word).join(' '));
  const dated = text.findIndex(line => /^(?:until|only on)\s*\d/i.test(line));
  const end = dated >= 0 && offerEnd(text[dated], checkedAt, offsetMinutes);
  if (!end || endOfDay(end.endDateKey, offsetMinutes) > checkedAt + FLYER_DAYS * DAY) return null;
  const above = text.slice(0, dated).map(splitCondition);
  const joined = (part, separator) => above.map(row => row[part]).filter(Boolean).join(separator);
  return { title: joined(0, ' ') || 'In-store flyer', note: joined(1, '; ') || null, endDateKey: end.endDateKey };
}

export function parseCovers(covers, list, checkedAt) {
  const rows = [];
  let unread = 0;
  for (const { url, tsv } of covers) {
    const words = storeOfferUrl(url, list) && parseCover(tsv, checkedAt, list.offsetMinutes);
    if (!words) { unread++; continue; }
    // A flyer that ended yesterday was read well; it is just over.
    const row = toRow({ url: storeOfferUrl(url, list), shop: list.name, ...words }, list, checkedAt);
    if (row) rows.push(row);
  }
  if (!covers.length) throw Error('UNRECOGNISED_LISTING');
  if (unread === covers.length) throw Error('UNREADABLE_FLYERS');
  return { rows: uniqueStoreOffers(rows), unread };
}

const byEnd = (a, b) => a.validUntil - b.validUntil || a.id.localeCompare(b.id);

export function mergeStoreOffers(previous = [], { offers = [], health = {} } = {}, now, policy) {
  // A page that was read again replaces its older list, so a withdrawn offer goes.
  const unread = row => !['ok', 'empty', 'partial'].includes(health[row?.retailerId]?.status);
  const rows = [...previous.filter(unread), ...offers]
    .map(row => validateStoreOffer(row, policy.storeLists.find(list => list.id === row?.retailerId), now, policy.freshHours)).filter(Boolean);
  return policy.storeLists.flatMap(list => uniqueStoreOffers(rows.filter(row => row.retailerId === list.id)).sort(byEnd).slice(0, policy.maxOffersPerStoreList));
}

export async function collectStoreOffers(policy, readCovers, now = Date.now) {
  const offers = [];
  const health = {};
  for (const list of policy.storeLists) {
    const checkedAt = now();
    try {
      const { rows, unread } = parseCovers(await readCovers(list), list, checkedAt);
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
