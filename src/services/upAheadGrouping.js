import {
  occurrenceLink, upAheadDateKey, upAheadEventBounds, upAheadEventDayKey, upAheadTimeMs,
} from './upAheadLifecycle.js';

// Shows several listings of one event, film or notice as one card. This is a
// display choice only: every listing keeps its own ID, link and stored record,
// and stays reachable from the card.
const EVENTS = new Set(['event', 'events', 'sports']);
const NOTICES = new Set(['alert', 'alerts', 'civic', 'weather_alerts']);

const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DATES = new RegExp(`\\b(?:${MONTHS})\\s+\\d{1,2}(?:\\s+(?:(?:to|and)\\s+)?\\d{1,2})?\\b|\\b\\d{1,2}(?:\\s+(?:(?:to|and)\\s+)?\\d{1,2})?\\s+(?:${MONTHS})\\b|\\b20\\d{2}\\b|\\b(?:\\d+|one|two|three|four|five)\\s+(?:hours?|days?)\\b`, 'g');
const FILLER = new Set(('a an and the of for in at on by with from to be is its it s held begin begins beginning run runs start starts '
  + 'scheduled set event program programme').split(' '));
// A course and a bootcamp on one subject are different things to attend.
const KINDS = ['course', 'bootcamp', 'workshop', 'concert', 'exhibition', 'expo', 'conference', 'seminar', 'marathon'];
const KIND_FILLER = new Set([...KINDS, 'master', 'winter', 'summer']);

const clean = value => String(value || '').normalize('NFKC').toLowerCase()
  .replace(/['’]s\b/g, '').replace(/['’]\d{2}\b/g, ' ').replace(/&/g, ' and ').replace(/\bx[\s-]?mas\b/g, 'christmas')
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const words = value => clean(value).split(' ').filter(Boolean);
const cityOf = item => clean(item.city || item.locationCanonical || item.region);

function venueWords(item) {
  const city = new Set(words(item.city));
  return words(item.venue || item.venueName).filter(word => !city.has(word));
}

function titleFeatures(item) {
  const all = clean(item.title).replace(DATES, ' ').split(' ').filter(Boolean);
  const drop = new Set([...words(item.city), ...venueWords(item)]);
  return {
    kinds: KINDS.filter(kind => all.includes(kind) || all.includes(`${kind}s`)),
    tokens: [...new Set(all.filter(word => !FILLER.has(word) && !KIND_FILLER.has(word) && !drop.has(word)))],
  };
}

// One added, dropped or changed letter in a long word is a spelling variant.
function sameWord(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 9 || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false;
  let start = 0;
  while (a[start] === b[start] && start < a.length) start += 1;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return long.slice(start + 1) === short.slice(start + (short.length === long.length ? 1 : 0));
}

function similarTitles(a, b) {
  if (!a.tokens.length || !b.tokens.length) return false;
  const numbers = row => row.tokens.filter(word => /\d/.test(word)).sort().join(' ');
  if (numbers(a) !== numbers(b)) return false;
  const [small, large] = a.tokens.length <= b.tokens.length ? [a.tokens, b.tokens] : [b.tokens, a.tokens];
  // Everything in the shorter title is in the longer one, and most of the longer is shared.
  return small.every(word => large.some(other => sameWord(word, other))) && small.length / large.length >= 0.6;
}

const isTimed = item => item.datePrecision === 'time';
const conflicts = (a, b) => Boolean(a && b && a !== b);

function eventConflict(a, b) {
  if (isTimed(a.item) && isTimed(b.item) && a.start !== b.start) return true;
  if (conflicts(a.item.sessionId, b.item.sessionId) || conflicts(a.item.occurrenceId, b.item.occurrenceId)) return true;
  if (a.title.kinds.length && b.title.kinds.length && !a.title.kinds.some(kind => b.title.kinds.includes(kind))) return true;
  return a.venue.length > 0 && b.venue.length > 0
    && !(a.venue.every(word => b.venue.includes(word)) || b.venue.every(word => a.venue.includes(word)));
}

const sameEvent = (a, b) => !eventConflict(a, b) && similarTitles(a.title, b.title);

const ROUNDUP = /\b(?:this week|in the week|new (?:\w+ )?(?:movies|releases)|releases from)\b/i;
// The film's name leads the headline and is followed by one of these.
const AFTER_FILM_NAME = /\s+(?:movie|ott|release date|stays on track|to (?:premiere|stream|release)|trailer)\b|\s*[:–—|]\s/i;
function filmName(item) {
  if (item.sourceGroup === 'tmdb' || ROUNDUP.test(item.title || '')) return '';
  const end = String(item.title || '').search(AFTER_FILM_NAME);
  const name = end > 0 ? clean(item.title.slice(0, end)) : '';
  return name && name.split(' ').length <= 6 && !['hindi', 'tamil', 'telugu', 'malayalam', 'kannada'].includes(name) ? name : '';
}

function prepare(item) {
  const day = upAheadDateKey(item);
  const category = EVENTS.has(item.category) ? 'event' : NOTICES.has(item.category) ? 'notice' : item.category;
  if (!day || item.reviewGroupStatus) return null;
  if (category === 'event') {
    return cityOf(item) && { item, scope: JSON.stringify([category, cityOf(item), day]), start: upAheadTimeMs(item.eventStartAt),
      venue: venueWords(item), title: titleFeatures(item), same: sameEvent };
  }
  if (category === 'movies') {
    const name = filmName(item);
    return name && { item, scope: JSON.stringify([category, day, name]), same: () => true };
  }
  // Notices for one day can cover different streets, so only copies of one
  // report are grouped, never reports that merely look alike.
  if (category === 'notice') {
    return item.source && { item, scope: JSON.stringify([category, cityOf(item), day, clean(item.source), clean(item.title)]), same: () => true };
  }
  return null;
}

// Weakest first; anything else counts as not stated.
export const SEVERITIES = ['Minor', 'Moderate', 'Severe', 'Extreme'];

// Lead with the most severe warning. Then prefer the listing that says most: a full date range or time, then a venue,
// then an official source, then the newest report. The ID settles ties.
function detail(item) {
  const { end } = upAheadEventBounds(item);
  const lastDay = end ? upAheadEventDayKey(end - 1, item) : null;
  return Number(Boolean(item.eventEndAt || lastDay > upAheadDateKey(item))) * 4 + Number(Boolean(item.venue)) * 2
    + Number(item.sourceAuthority === 'official');
}
function byDetail(a, b) {
  return SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity) || detail(b) - detail(a) || upAheadTimeMs(b.publishedAt) - upAheadTimeMs(a.publishedAt)
    || String(a.id || '').localeCompare(String(b.id || ''));
}

export function groupUpAheadListings(items = []) {
  const scopes = new Map();
  const groupOf = new Map();
  for (const item of items) {
    const row = prepare(item);
    if (!row) continue;
    if (!scopes.has(row.scope)) scopes.set(row.scope, []);
    const groups = scopes.get(row.scope);
    // Joining through one similar listing must not bring in a conflicting one.
    const group = groups.find(members => members.some(other => row.same(row, other))
      && (row.same !== sameEvent || !members.some(other => eventConflict(row, other))));
    if (group) { group.push(row); groupOf.set(item, group); } else { const created = [row]; groups.push(created); groupOf.set(item, created); }
  }
  const shown = new Set();
  return items.flatMap(item => {
    const group = groupOf.get(item);
    if (!group || group.length < 2) return [item];
    if (shown.has(group)) return [];
    shown.add(group);
    const listings = group.map(row => row.item).sort(byDetail);
    return [{ ...listings[0], groupedListings: listings, listingCount: listings.length,
      listingSourceCount: new Set(listings.map(row => clean(row.source) || occurrenceLink(row.link || row.url))).size }];
  });
}

export function groupMembers(item) {
  return item?.groupedListings || (item ? [item] : []);
}
