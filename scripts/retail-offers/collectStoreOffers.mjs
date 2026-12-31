import { createHash } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { storeOfferUrl, uniqueStoreOffers, validateStoreOffer } from '../../src/utils/retailOfferContract.js';
import { endOfDay, offerEnd } from '../../src/utils/offerText.js';

const HOUR = 3600000;
const DAY = 24 * HOUR;

// The cover stays on the shop's own server; the card only points to it, as the online prices do with product pictures.
function toRow({ url, shop, title, note, endDateKey, image, products }, list, checkedAt) {
  const validUntil = endOfDay(endDateKey, list.offsetMinutes);
  return validateStoreOffer({ id: `store-${createHash('sha256').update(`${list.id}|${url}`).digest('hex').slice(0, 20)}`, kind: 'store', retailerId: list.id,
    shop, title, note, image, products, url, checkedAt, endDateKey, validUntil, expiresAt: Math.min(validUntil, checkedAt + DAY) }, list, checkedAt);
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

// Product names stand on the cover's own front page, in small print below each price. The wide picture is needed to read them.
// Prices are not read: "18.900" came back as "18.200" and "4.990" as "4.290".
const NAMES = { from: .2, to: .62, tall: 34, max: 10 };
const SIZE = /^\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?)?(?:gm|g|kg|ml|ltr|l|pcs?|[’']s)$/i;
const SMALL_WORDS = /^(?:per|pc|pcs|pack|with|and|in|of|x|ml)$/;
const PRINT = /\b(?:products? images?|illustrative|customers?|featuring|registered|shop online|digital|megastore|selected products|dec|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov)\b/i;

/** The products a cover names, as far as every word of the name was sure. */
export function parseProducts(tsv) {
  const lines = new Map();
  let height = 0;
  for (const entry of String(tsv).split('\n').slice(1)) {
    const [level, page, block, paragraph, line, , left, top, , tall, sure, word] = entry.split('\t');
    if (level === '1') height = Number(tall);
    if (level !== '5' || !word?.trim() || top < height * NAMES.from || top > height * NAMES.to) continue;
    const key = [page, block, paragraph, line].join('.');
    lines.set(key, [...lines.get(key) || [], { word: word.trim(), sure: Number(sure), left: Number(left), top: Number(top), tall: Number(tall) }]);
  }
  const named = [];
  for (const words of lines.values()) {
    // "5kg" is often read as "Skg", with full confidence: a size or model that is not a plain one is left out, the name stays.
    const kept = words.filter(row => (/\d/.test(row.word) || /^S\w*(?:kg|gm|ltr|ml)$/i.test(row.word) ? row.sure >= SURE && (SIZE.test(row.word) || /^\d+$/.test(row.word)) : /[a-z]/i.test(row.word) || row.word === '+' || row.word === '&'));
    while (kept.length && !/[\w’')]$/.test(kept.at(-1).word)) kept.pop();
    const letters = kept.filter(row => /[a-z]/i.test(row.word) && !SIZE.test(row.word));
    const text = kept.map(row => row.word).join(' ');
    if (!letters.length || letters.some(row => row.sure < SURE || row.tall > NAMES.tall || !/^[A-Za-z][A-Za-z’'.-]*$/.test(row.word)) || PRINT.test(text)) continue;
    if (letters.some(row => /^[a-z]/.test(row.word) && !SMALL_WORDS.test(row.word)) || letters.length > 1 && letters.every(row => row.word === row.word.toUpperCase())) continue;
    named.push({ text, count: letters.length, left: words[0].left, top: Math.min(...words.map(row => row.top)) });
  }
  named.sort((a, b) => a.top - b.top || a.left - b.left);
  const names = [];
  for (const row of named) {
    // A long name goes on in the line below.
    const above = names.find(other => Math.abs(other.left - row.left) <= 14 && row.top - other.last > 12 && row.top - other.last <= 36);
    if (above) { above.text += ` ${row.text}`; above.last = row.top; }
    else if (row.count > 1 && /^[A-Z]/.test(row.text)) names.push({ ...row, last: row.top });
  }
  return [...new Set(names.map(row => row.text.replace(/(?:\s+\d+)?\s+x$/, '').slice(0, 80).trim()))].slice(0, NAMES.max);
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
      if (!url || image?.protocol !== 'https:' || image.host !== list.pictureHost) continue;
      const wide = URL.parse((picture.srcset || '').split(',').at(-1).trim().split(/\s/)[0], list.url);
      covers.set(url, { url, image: image.href, wide: wide?.host === list.pictureHost && wide.protocol === 'https:' ? wide.href : null });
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
  for (const { url, tsv, image, wideTsv } of covers) {
    const words = storeOfferUrl(url, list) && parseCover(tsv, checkedAt, list.offsetMinutes);
    if (!words) { unread++; continue; }
    // A flyer that ended yesterday was read well; it is just over.
    const row = toRow({ url: storeOfferUrl(url, list), shop: list.name, ...words, image, products: parseProducts(wideTsv || '') }, list, checkedAt);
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
