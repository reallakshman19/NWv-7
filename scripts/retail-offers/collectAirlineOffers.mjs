import { createHash } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { airlineOfferUrl, validateAirlineOffer } from '../../src/utils/retailOfferContract.js';
import { offerBenefit, offerEnd } from '../../src/utils/offerText.js';

const DAY = 86400000;
const clean = value => String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/[\s\u200b]+/g, ' ').trim();
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

// Only facts are taken: name of the offer, its benefit, last booking day and link.
function toRow({ url, title, benefit, terms, bookBy }, source, checkedAt) {
  return validateAirlineOffer({ id: `airline-${createHash('sha256').update(`${source.id}|${url}`).digest('hex').slice(0, 20)}`,
    airline: source.id, title, benefit, terms, bookBy, url, checkedAt }, source, checkedAt);
}

function benefitIn(text) {
  const found = offerBenefit(text);
  return found && capital(found.kind === 'from' ? `fares ${found.text}` : found.text);
}

/** The flight offers on Malaysia Airlines' promotions list for India. */
export function parseMalaysiaPromotions(text, source, checkedAt) {
  const tiles = [];
  const walk = value => {
    if (!value || typeof value !== 'object') return;
    if (typeof value.tileTitle === 'string') tiles.push(value);
    else Object.values(value).forEach(walk);
  };
  walk(JSON.parse(text));
  if (!tiles.length) throw Error('UNRECOGNISED_LISTING');
  return tiles.map(tile => {
    const title = clean(tile.tileTitle), words = `${title}. ${clean(tile.promoTileDescription)}`;
    if (!(tile.promoTag || []).some(tag => tag?.name === 'flights')) return null;
    // Many tiles only advertise a city. An offer says so, and names its last booking day.
    if (!/\b(?:fares?|offers?|sales?|deals?|discounts?)\b|%\s*off\b/i.test(words)) return null;
    const label = /\bbook by\b/i.test(tile.promoTileIconText || '') && offerEnd(tile.promoTileIconText, checkedAt, source.offsetMinutes)?.endDateKey;
    if (!label) return null;
    // The list holds the day twice, and the two can differ: the earlier one is safe.
    const validity = offerEnd(`until ${clean(tile.validityPeriod)}`, checkedAt, source.offsetMinutes)?.endDateKey;
    const page = URL.parse(`${tile.ctaUrl}.html`, source.url);
    return { url: page && airlineOfferUrl(page.href, source), title, benefit: benefitIn(words) || 'Special fares, no amount stated',
      terms: 'For flights from India. The routes and travel dates are on the airline’s page.', bookBy: validity && validity < label ? validity : label };
  }).filter(row => row?.url).map(row => toRow(row, source, checkedAt)).filter(Boolean);
}

function documentOf(html, url) {
  return new JSDOM(html, { url, virtualConsole: new VirtualConsole() });
}
// "Date : 21 09, 2026"
function newsDay(text) {
  const [, day, month, year] = clean(text).match(/Date\s*:\s*(\d{1,2})\s+(\d{1,2}),\s*(20\d{2})/) || [];
  return day ? Date.UTC(Number(year), Number(month) - 1, Number(day)) : null;
}

const SALE_DAYS = 60;
/** Recent sale announcements on Oman Air's news page: `{ url, title, published }`. */
export function omanAirSalesIn(html, source, checkedAt) {
  const dom = documentOf(html, source.url);
  try {
    const cards = [...dom.window.document.querySelectorAll('.card-block')].map(card => ({ title: clean(card.querySelector('.section-title')?.textContent),
      published: newsDay(card.textContent), url: airlineOfferUrl(card.querySelector('a[href*="/PressRelease/"]')?.href, source) }));
    if (!cards.some(card => card.title && card.published && card.url)) throw Error('UNRECOGNISED_LISTING');
    return cards.filter(card => card.url && card.published > checkedAt - SALE_DAYS * DAY && card.published < checkedAt + DAY
      && /\b(?:sale|offers?)\b|%\s*off\b/i.test(card.title) && benefitIn(card.title));
  } finally { dom.window.close(); }
}

/** One announcement as an offer, or null when it does not state until when to book. */
export function parseOmanAirSale(html, { url, title, published }, source, checkedAt) {
  const dom = documentOf(html, url);
  try {
    const sentences = [...dom.window.document.querySelectorAll('#press_value p')].flatMap(node => clean(node.textContent).split(/(?<=[a-z0-9]\.)\s+(?=[A-Z])/));
    // Other dates in the text are about new routes or the travel period.
    const end = sentences.filter(text => /\b(?:sale|offer|promotion|fares|book)\b/i.test(text))
      .map(text => offerEnd(text, published, source.offsetMinutes)).find(Boolean);
    if (!end || end.endsAt < published || end.endsAt > published + SALE_DAYS * DAY) return null;
    return toRow({ url, title: title.match(/(?:\d+-Day\s+)?(?:[A-Z][a-z]+\s+)?Sale\b/)?.[0] || 'Fare offer', benefit: benefitIn(title),
      terms: 'Seats are limited. The routes and travel dates are on the airline’s page.', bookBy: end.endDateKey }, source, checkedAt);
  } finally { dom.window.close(); }
}

const ADAPTERS = {
  'malaysia-promotions': async (source, read, checkedAt) => parseMalaysiaPromotions(await read(source, source.url), source, checkedAt),
  'oman-air-news': async (source, read, checkedAt) => {
    const rows = [];
    for (const sale of omanAirSalesIn(await read(source, source.url), source, checkedAt).slice(0, 3)) rows.push(parseOmanAirSale(await read(source, sale.url), sale, source, checkedAt));
    return rows.filter(Boolean);
  },
};

const byEnd = (a, b) => a.bookBy.localeCompare(b.bookBy) || a.id.localeCompare(b.id);

export function mergeAirlineOffers(previous = [], { offers = [], health = {} } = {}, now, policy) {
  // A page that was read again replaces its older list, so a withdrawn offer goes.
  const unread = row => !['ok', 'empty'].includes(health[row?.airline]?.status);
  return (policy.airlineSources || []).flatMap(source => {
    const rows = [...previous.filter(unread), ...offers].filter(row => row?.airline === source.id)
      .map(row => validateAirlineOffer(row, source, now, policy.freshHours)).filter(Boolean);
    return [...new Map(rows.map(row => [row.url, row])).values()].sort(byEnd).slice(0, policy.maxOffersPerAirline);
  });
}

export async function collectAirlineOffers(policy, read, now = Date.now) {
  const offers = [];
  const health = {};
  for (const source of policy.airlineSources) {
    const checkedAt = now();
    try {
      const rows = await ADAPTERS[source.adapter](source, read, checkedAt);
      offers.push(...rows);
      health[source.id] = { status: rows.length ? 'ok' : 'empty', checkedAt, offers: rows.length };
    } catch (error) {
      const code = String(error?.message || '');
      health[source.id] = { status: 'unavailable', checkedAt, offers: 0, error: /^(HTTP_\d{3}|[A-Z]+(?:_[A-Z]+)+)$/.test(code) ? code : 'SOURCE_UNAVAILABLE' };
    }
  }
  return { offers, health };
}
