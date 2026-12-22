import noticePolicy from '../../config/upahead_retention_policy.json' with { type: 'json' };
import { addCalendarDays, isCalendarDateKey, parsePublicationDate, toLocalDateKey, toUtcCalendarDateKey } from '../utils/dateKey.js';
import { upAheadCityLocation } from './upAheadLocation.js';
import { OFFER_FALLBACK_HOURS, UPAHEAD_MAX_ACTIVE_HOURS } from '../config/horizonPolicy.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
// India and Oman keep fixed offsets all year. The collector reads the same table.
const { venueUtcOffsetMinutes: VENUE_OFFSETS, regionUtcOffsetMinutes: REGION_OFFSETS } = noticePolicy;
export const UP_AHEAD_SOURCE_LOOKBACK_MS = 7 * 24 * HOUR_MS;

export function upAheadTimeMs(value) {
  if (!value) return 0;
  if (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))) {
    const timestamp = Number(value);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;
    return timestamp < 10_000_000_000 ? timestamp * 1000 : timestamp;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return isCalendarDateKey(value) ? (Date.parse(`${value}T00:00:00`) || 0) : 0;
  }
  return new Date(value).getTime() || 0;
}

export function upAheadDateKey(item) {
  const key = item?.eventDateKey;
  if (key != null && key !== '') {
    // Explicit day keys may have been transported as numeric UTC midnight.
    if (typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key)) return isCalendarDateKey(key) ? key : null;
    const ms = upAheadTimeMs(key);
    return ms ? toUtcCalendarDateKey(ms) : null;
  }
  const value = item?.eventDate || item?.date || item?.releaseDate || item?.planDate;
  if (value != null && value !== '') {
    const ms = upAheadTimeMs(value);
    if (item?.publicationOnlyId && ['day', 'range'].includes(item.datePrecision) && ms && ms % DAY_MS === 0) return toUtcCalendarDateKey(ms);
    return toLocalDateKey(value);
  }
  const ms = upAheadTimeMs(item?.eventStartAt);
  if (!ms) return null;
  // Collector's day-precision eventStartAt is a UTC calendar sentinel. Legacy
  // numeric midnight rows predate datePrecision; explicit timed rows retain
  // local instant semantics. Offset-bearing holiday rows already carry keys.
  const numeric = typeof item.eventStartAt === 'number' || /^\d+$/.test(String(item.eventStartAt));
  if (numeric && (item.datePrecision === 'day' || (!item.datePrecision && ms % DAY_MS === 0))) return toUtcCalendarDateKey(ms);
  return upAheadEventDayKey(ms, item);
}

function eventOffset(item) {
  const city = upAheadCityLocation(item);
  if (Object.hasOwn(VENUE_OFFSETS, city)) return VENUE_OFFSETS[city] * 60_000;
  // No city: national items keep their country's calendar day.
  const region = !city && [item?.region, item?.locationCanonical]
    .map(value => String(value || '').toLowerCase().trim()).find(value => Object.hasOwn(REGION_OFFSETS, value));
  if (region) return REGION_OFFSETS[region] * 60_000;
  // The collector's calendar keys share a UTC clock when a venue is unknown.
  // Legacy timed rows without a recognized venue retain their local date keys.
  return !item?.eventStartAt || item.datePrecision === 'day' ? 0 : null;
}

function eventMidnight(key, item) {
  if (!isCalendarDateKey(key)) return 0;
  const offset = eventOffset(item);
  return offset == null ? upAheadTimeMs(key) : Date.parse(`${key}T00:00:00Z`) - offset;
}

export function upAheadEventDayKey(value, item) {
  if (isCalendarDateKey(value)) return value;
  const offset = eventOffset(item);
  const ms = upAheadTimeMs(value);
  if (!ms) return null;
  return offset == null ? toLocalDateKey(ms) : toUtcCalendarDateKey(ms + offset);
}

// Wall-clock start at the event's own city, only when the source gave a time.
export function upAheadEventClock(item) {
  const ms = item?.datePrecision === 'time' ? upAheadTimeMs(item.eventStartAt) : 0;
  if (!ms) return null;
  const offset = eventOffset(item) ?? -new Date(ms).getTimezoneOffset() * 60_000;
  return new Date(ms + offset).toISOString().slice(11, 16);
}

function isUtcDaySentinel(value, item) {
  const numeric = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value));
  const ms = upAheadTimeMs(value);
  return Boolean(numeric && item.datePrecision === 'day' && ms && ms % DAY_MS === 0);
}

function isInclusiveEndDay(value, item) {
  const ms = upAheadTimeMs(value);
  return Boolean(['day', 'range'].includes(item?.datePrecision)
    && isCalendarDateKey(item?.eventDateEndKey) && ms && ms % DAY_MS === 0
    && toUtcCalendarDateKey(ms) === item.eventDateEndKey);
}

function eventEndpoint(value, item, end = false) {
  if (end && isInclusiveEndDay(value, item)) return eventMidnight(addCalendarDays(item.eventDateEndKey, 1), item);
  if (isCalendarDateKey(value)) return eventMidnight(value, item);
  if (isUtcDaySentinel(value, item)) return eventMidnight(toUtcCalendarDateKey(upAheadTimeMs(value)), item);
  return upAheadTimeMs(value);
}

export function upAheadEventBounds(item) {
  const day = upAheadDateKey(item);
  const endDay = item?.eventDateEndKey;
  const exclusive = item?.eventDateEndExclusiveKey;
  const hasCalendarRange = Boolean(day && (
    (isCalendarDateKey(endDay) && endDay >= day)
    || (isCalendarDateKey(exclusive) && exclusive > day)
  ));
  const exclusiveKey = isCalendarDateKey(exclusive) && exclusive > day
    ? exclusive
    : addCalendarDays(isCalendarDateKey(endDay) && endDay >= day ? endDay : day, 1);
  return {
    start: eventEndpoint(item?.eventStartAt, item) || eventMidnight(day, item),
    end: eventEndpoint(item?.eventEndAt, item, true) || eventMidnight(exclusiveKey, item),
    hasCalendarRange,
  };
}

export function upAheadPlannerDayKey(item, now = Date.now()) {
  const day = upAheadDateKey(item);
  const today = upAheadEventDayKey(now, item);
  const { start, end } = upAheadEventBounds(item);
  return day && day < today && start > 0 && start <= now && now < end ? today : day;
}

export function getUpAheadWindowStatus(item, { asOfDate = Date.now(), plannerWindowDays = 7 } = {}) {
  const day = upAheadDateKey(item);
  if (!day) return 'missing_date';
  const observed = isCalendarDateKey(asOfDate)
    ? eventMidnight(asOfDate, item)
    : Number(parsePublicationDate(asOfDate) || new Date());
  const today = upAheadEventDayKey(observed, item);
  const { end } = upAheadEventBounds(item);
  if (day < today && !end) return 'before_window';
  if (end && end <= observed) return 'before_window';
  if (day > addCalendarDays(today, plannerWindowDays - 1)) return 'after_window';
  return 'inside_window';
}

const NOTICE_SUFFIX = /^ - (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) \(([0-9]{2})\.([0-9]{2})\.(20[0-9]{2})\)$/i;
const NOTICE_WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// Cap stale legacy snapshots too. A headline date establishes day precision
// only; it cannot create an event, match an issuer, or extend a shorter expiry.
export function scheduledNoticeDayCutoff(item) {
  const category = String(item?.category || '').toLowerCase();
  if (!['alert', 'alerts', 'civic'].includes(category)) return 0;
  if (['eventStartAt', 'eventEndAt', 'eventDateKey', 'eventDateEndKey', 'eventDateEndExclusiveKey']
    .some(key => item[key])) return 0;
  const publisher = String(item.source || '').trim().toLowerCase();
  const city = String(item.city || '').trim().toLowerCase();
  const title = String(item.title || '').trim();
  for (const rule of noticePolicy.scheduledNoticeHeadlineRules) {
    const prefix = rule.headlinePrefix;
    if (publisher !== rule.publisher || city !== rule.city || !rule.categories.includes(category)
      || !title.toLowerCase().startsWith(prefix.toLowerCase())) continue;
    const match = title.slice(prefix.length).match(NOTICE_SUFFIX);
    if (!match) continue;
    try {
      const url = new URL(item.sourceUrl);
      if (url.protocol !== 'https:' || !rule.sourceHosts.includes(url.hostname)
        || url.username || url.password || url.port) continue;
    } catch { continue; }
    const [, weekday, day, month, year] = match;
    const midnight = Date.parse(`${year}-${month}-${day}T00:00:00Z`);
    if (!midnight || !isCalendarDateKey(`${year}-${month}-${day}`)
      || NOTICE_WEEKDAYS[new Date(midnight).getUTCDay()] !== weekday.toLowerCase()) continue;
    return midnight + DAY_MS - rule.utcOffsetMinutes * 60_000;
  }
  return 0;
}

export function upAheadExpiryMs(item) {
  if (!item || item.suppressionReason || item.displayEligible === false) return 0;
  const { start, end, hasCalendarRange } = upAheadEventBounds(item);
  const recordedEnd = upAheadTimeMs(item.eventEndAt);
  // The collector's date-only expiry often shares the inclusive end-day
  // UTC sentinel. Interpret it as the venue-local *exclusive next midnight*,
  // not midnight at the start of the event's last calendar day.
  const convertedDeadline = value => recordedEnd && isInclusiveEndDay(item.eventEndAt, item)
    && upAheadTimeMs(value) === recordedEnd ? end : upAheadTimeMs(value);
  const noticeCutoff = scheduledNoticeDayCutoff(item) || Infinity;
  const deadlines = [
    recordedEnd || hasCalendarRange ? end : 0,
    convertedDeadline(item.expiryAt),
    convertedDeadline(item.lifecycle?.displayUntil),
  ].filter(Boolean);

  const timestamp = upAheadTimeMs(item.publishedAt || item.publishDate || item.firstSeenAt || item.observedAt);
  const verifiedAt = upAheadTimeMs(item.lastVerifiedAt || item.observedAt || item.firstSeenAt || item.publishedAt);
  // Date-only event, movie or festival records carry a verified calendar
  // occurrence without necessarily having a separate eventStartAt clock.
  // The venue-local date boundary is an eligible non-sliding anchor.
  const eventStart = upAheadTimeMs(item.eventStartAt) || start;
  // A source re-observation renews eligibility; an app/snapshot refresh does not.
  // Future occurrences can wait in the pending pool until their verified event.
  const firstVisibleAt = upAheadTimeMs(item.firstVisibleAt);
  const anchor = Math.max(verifiedAt, firstVisibleAt || eventStart);
  const maxHours = noticePolicy.maximumActiveWindowHoursByCategory[item.category] || UPAHEAD_MAX_ACTIVE_HOURS;
  const activeCap = anchor ? anchor + maxHours * HOUR_MS : 0;
  if (!activeCap) return 0;
  if (deadlines.length) return Math.min(activeCap, noticeCutoff, ...deadlines);
  if (end) return Math.min(end, activeCap, noticeCutoff);

  // Legacy undated rows use a bounded fallback, never a rolling fetch-time TTL.
  if (!timestamp) return 0;
  const category = String(item.category || '').toLowerCase();
  if (['offer', 'shopping', 'airline_offer', 'airlines'].includes(category)) {
    return Math.min(activeCap, timestamp + OFFER_FALLBACK_HOURS * HOUR_MS);
  }
  if (['alert', 'alerts', 'weather_alert', 'weather_alerts', 'civic'].includes(category)) {
    const hours = noticePolicy.categoryDefaultRetentionHours[category === 'weather_alert' ? 'weather_alerts' : category]
      || noticePolicy.categoryDefaultRetentionHours.alerts;
    return Math.min(activeCap, noticeCutoff, timestamp + hours * HOUR_MS);
  }
  return Math.min(activeCap, timestamp + UP_AHEAD_SOURCE_LOOKBACK_MS);
}

export function isUpAheadItemActive(item, now = Date.now()) {
  return now < upAheadExpiryMs(item);
}

export function occurrenceLink(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    url.hash = '';
    for (const name of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$)/i.test(name)) url.searchParams.delete(name);
    }
    url.searchParams.sort();
    return url.href;
  } catch {
    return '';
  }
}

function listingLink(item, exact = Boolean(item.sourceObservationId)) {
  const url = item.link || item.url;
  const canonical = occurrenceLink(url);
  return canonical && exact ? new URL(url).href : canonical;
}

const textKey = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const locationKey = item => JSON.stringify([textKey(item.locationCanonical || item.city || item.region), textKey(item.venue || item.venueName || item.address)]);
const startKey = item => item.eventStartAt && !['day','range'].includes(item.datePrecision) && !/^\d{4}-\d{2}-\d{2}$/.test(String(item.eventStartAt)) ? String(upAheadTimeMs(item.eventStartAt)) : '';
const categoryKey = item => ['event','events','sports'].includes(item.category) ? 'event' : item.category || '';
// Raw publisher IDs and URLs are aliases, never unscoped occurrence IDs.
// Explicit occurrence identity (or a source-scoped canonical lineage) is the
// only authority for a reschedule across different date/time slots.
function lineageKeys(item) {
  const keys = [];
  if (item.occurrenceId) keys.push(`occ:${item.occurrenceId}`);
  if (item.revisionOf) keys.push(`occ:${item.revisionOf}`);
  // Existing canonical live IDs can be stable across revisions. Raw snapshot
  // conversion marks its IDs as publication-only, not authoritative lineage.
  if (!item.publicationOnlyId && item.canonicalId && item.source && item.title) {
    keys.push(`canonical:${textKey(item.source)}:${item.canonicalId}:${textKey(item.title)}:${locationKey(item)}:${categoryKey(item)}`);
  }
  return [...new Set(keys)];
}
function slot(item) {
  // A scoped, publisher-declared session ID distinguishes untimed sessions
  // sharing one event page/day; it is not a generic article identity.
  return JSON.stringify([upAheadDateKey(item) || '', startKey(item), locationKey(item), categoryKey(item), textKey(item.title), textKey(item.sessionId)]);
}
function aliases(item) {
  const scope = JSON.stringify([slot(item), item.occurrenceId || item.revisionOf || '']);
  const link = listingLink(item);
  const idScope = item.publicationOnlyId && categoryKey(item) === 'event' && link
    ? JSON.stringify([scope, listingLink(item, true)]) : scope;
  const keys = [item.hiddenKey, item.canonicalId, item.id, ...(item.upAheadIds || [])]
    .filter(id => id && !/^https?:\/\//i.test(id)).map(id => `id:${id}:${idScope}`);
  if (link) keys.push(`link:${link}:${scope}`);
  const title = textKey(item.title);
  if (title && !link && (!keys.length || (upAheadDateKey(item) && (item.city || item.locationCanonical || item.venue)))) keys.push(`title:${title}:${scope}`);
  return keys;
}
export function upAheadIdentityKeys(item) {
  return [...new Set([...lineageKeys(item).filter(k => k.startsWith('occ:')), ...aliases(item), ...(item.occurrenceKey ? [item.occurrenceKey] : [])])];
}
export function upAheadOccurrenceKey(item) {
  if (item.occurrenceKey) return item.occurrenceKey;
  const link = listingLink(item);
  return lineageKeys(item).find(k => k.startsWith('occ:')) || (link ? `link:${link}:${slot(item)}` : aliases(item)[0] || `title:${textKey(item.title)}:${slot(item)}`);
}
// Provider IDs are not always scoped to one event session. A bare ID
// cannot join two slots or make a day-only notice a bridge between them.
function agreesOnExplicitOccurrence(a,b){
  if(categoryKey(a)!=='event'||categoryKey(b)!=='event')return true;
  const conflict=(x,y)=>Boolean(x&&y&&x!==y);
  const city=x=>textKey(x.city||x.locationCanonical||x.region);
  const venue=x=>textKey(x.venue||x.venueName||x.address);
  const session=x=>String(x.sessionId||'');
  if(conflict(city(a),city(b))||conflict(venue(a),venue(b))||session(a)!==session(b))return false;
  const scope=x=>JSON.stringify([upAheadDateKey(x),startKey(x),city(x),venue(x),session(x)]);
  if(scope(a)===scope(b))return true;
  const aRevisesB=Boolean(a.revisionOf&&a.revisionOf===b.occurrenceId);
  const bRevisesA=Boolean(b.revisionOf&&b.revisionOf===a.occurrenceId);
  if(aRevisesB===bRevisesA)return false;
  const linkA=occurrenceLink(a.link||a.url),linkB=occurrenceLink(b.link||b.url);
  if(linkA&&linkA===linkB)return true;
  const issuer=x=>textKey(x.sourceGroup||x.source);
  const record=x=>x.sourceObservationId||x.id||x.canonicalId;
  return Boolean(issuer(a)&&issuer(a)===issuer(b)&&record(a)&&record(a)===record(b));
}

// A synchronous merge owns its comparison features. Inputs are never
// mutated in this pass: combining a revision creates a new object, so a
// replacement cannot inherit stale lineage, aliases or date features.
function createOccurrenceComparison(){
  const prepared=new WeakMap(),projected=new WeakMap(),explicitIds=new WeakMap();
  function ids(item){let value=explicitIds.get(item);if(!value){value=[item.occurrenceId,item.revisionOf].filter(Boolean);explicitIds.set(item,value);}return value;}
  function features(item){
    let value=prepared.get(item);
    if(!value){
      value={
        item,
        category:categoryKey(item), session:item.sessionId,
        start:startKey(item), day:upAheadDateKey(item), slot:slot(item),
        lineage:lineageKeys(item), observed:upAheadTimeMs(item.observedAt),
        // Exact listing identity is needed only by scoped listings.
        exactLink:undefined, aliasSet:undefined,
      };
      prepared.set(item,value);
    }
    return value;
  }
  const exactLink=f=>f.exactLink===undefined?(f.exactLink=listingLink(f.item,true)):f.exactLink;
  const aliasSet=f=>f.aliasSet||(f.aliasSet=new Set(aliases(f.item)));
  function same(a,b){
    if(!a||!b)return false;
    // Retain the explicit session/occurrence short circuits before doing any
    // canonical date or URL work.
    if(a.sessionId&&b.sessionId&&String(a.sessionId)!==String(b.sessionId))return false;
    const explicitA=ids(a),explicitB=ids(b);
    if(explicitA.length&&explicitB.length&&!explicitA.some(id=>explicitB.includes(id)))return false;
    if(explicitA.some(id=>explicitB.includes(id)))return agreesOnExplicitOccurrence(a,b);
    const x=features(a),y=features(b);
    const scopedListing=a.sourceObservationId||b.sourceObservationId
      ||(a.publicationOnlyId&&b.publicationOnlyId&&a.id===b.id&&x.category==='event'&&y.category==='event');
    const linkA=scopedListing&&exactLink(x),linkB=scopedListing&&exactLink(y);
    if(linkA&&linkB&&linkA!==linkB)return false;
    const lineage=x.lineage.some(k=>y.lineage.includes(k));
    const revised=a.firstSeenAt&&a.firstSeenAt===b.firstSeenAt&&x.observed!==y.observed;
    const explicitRevision=a.revisionAt||b.revisionAt;
    if(lineage&&(revised||explicitRevision)&&!(x.start&&y.start&&x.start!==y.start))return true;
    if(a.occurrenceKey&&b.occurrenceKey&&a.occurrenceKey===b.occurrenceKey&&(explicitA.length||explicitB.length))return true;
    if(x.slot!==y.slot)return false;
    if(linkA&&linkA===linkB)return true;
    const right=aliasSet(y);
    for(const key of aliasSet(x))if(right.has(key))return true;
    return Boolean(a.occurrenceKey&&a.occurrenceKey===b.occurrenceKey);
  }
  function eventProjection(item){
    if(item.category==='event')return item;
    let row=projected.get(item);
    if(!row){row={...item,category:'event'};projected.set(item,row);}
    return row;
  }
  function display(a,b){return same(a,b)||Boolean(a&&b&&same(eventProjection(a),eventProjection(b)));}
  return {same,display,features};
}
export function sameUpAheadOccurrence(a, b) {
  if (!a || !b) return false;
  if (a.sessionId && b.sessionId && String(a.sessionId) !== String(b.sessionId)) return false;
  const explicitA = [a.occurrenceId, a.revisionOf].filter(Boolean);
  const explicitB = [b.occurrenceId, b.revisionOf].filter(Boolean);
  if (explicitA.length && explicitB.length && !explicitA.some(x => explicitB.includes(x))) return false;
  if (explicitA.some(x => explicitB.includes(x))) return agreesOnExplicitOccurrence(a,b);
  const scopedListing = a.sourceObservationId || b.sourceObservationId
    || (a.publicationOnlyId && b.publicationOnlyId && a.id === b.id
      && categoryKey(a) === 'event' && categoryKey(b) === 'event');
  const linkA = scopedListing && listingLink(a, true);
  const linkB = scopedListing && listingLink(b, true);
  if (linkA && linkB && linkA !== linkB) return false;
  // Legacy canonical lineage is only accepted across dates with matching
  // first-seen evidence and a different observation/revision time. Equal
  // observation-time siblings are not revisions. Timed sessions need explicit
  // occurrence lineage to change their start time.
  const lineage = lineageKeys(a).some(k => lineageKeys(b).includes(k));
  const revised = a.firstSeenAt && a.firstSeenAt === b.firstSeenAt
    && upAheadTimeMs(a.observedAt) !== upAheadTimeMs(b.observedAt);
  const explicitRevision = a.revisionAt || b.revisionAt;
  if (lineage && (revised || explicitRevision) && !(startKey(a) && startKey(b) && startKey(a)!==startKey(b))) return true;
  // An occurrence key persisted after an authoritative merge can retain its
  // identity across subsequent copies, but cannot bridge different slots.
  if (a.occurrenceKey && b.occurrenceKey && a.occurrenceKey === b.occurrenceKey && (explicitA.length || explicitB.length)) return true;
  if (slot(a) !== slot(b)) return false;
  if (linkA && linkA === linkB) return true;
  return aliases(a).some(k => aliases(b).includes(k)) || Boolean(a.occurrenceKey && a.occurrenceKey === b.occurrenceKey);
}

// Category routes may project one advertised occurrence into several tabs.
// Compare its remaining identity (date, time, venue, session and article aliases)
// when constructing a combined feed, while keeping each category's own rows.
export function sameUpAheadDisplayOccurrence(a, b) {
  return sameUpAheadOccurrence(a, b) || Boolean(a && b && sameUpAheadOccurrence(
    { ...a, category: 'event' }, { ...b, category: 'event' },
  ));
}
function compareRevision(a, b, context) {
  const explicit = upAheadTimeMs(a.revisionAt || a.updatedAt) - upAheadTimeMs(b.revisionAt || b.updatedAt);
  if (explicit) return explicit;
  const observed = upAheadTimeMs(a.observedAt) - upAheadTimeMs(b.observedAt);
  if (observed) return observed;
  // A deterministic tie is not a claim that one publisher is authoritative.
  const key = x => {const f=context?.features(x);return JSON.stringify([f?f.day:upAheadDateKey(x), f?f.start:startKey(x), x.source || '', x.id || '', x.title || '', x.description || '']);};
  return key(a).localeCompare(key(b));
}
function combineOccurrence(existing, item, latest) {
  const previous = latest === item ? existing : item;
  const ids = [item,existing].flatMap(x => [x.hiddenKey,x.canonicalId,x.id,...(x.upAheadIds||[])]);
  const seen = [existing.firstSeenAt,item.firstSeenAt].filter(Boolean).sort((a,b)=>upAheadTimeMs(a)-upAheadTimeMs(b));
  const result = { ...previous, ...latest,
    hiddenKey: existing.hiddenKey || existing.canonicalId || existing.id || latest.hiddenKey,
    occurrenceKey: existing.occurrenceKey,
    firstSeenAt: seen[0], upAheadIds: [...new Set(ids.filter(Boolean))],
    _timelineEligible: Boolean(existing._timelineEligible || item._timelineEligible),
  };
  // Across a reschedule, stale validity fields must not expire the new date.
  if (slot(previous) !== slot(latest)) for (const field of ['eventStartAt','eventEndAt','eventDateEndKey','expiryAt','lifecycle','planDate','eventDate','date','releaseDate']) {
    if (!Object.hasOwn(latest,field)) delete result[field];
  }
  return result;
}

function eventListingSourceId(item) {
  if (!item.publicationOnlyId || categoryKey(item) !== 'event' || item.occurrenceId || item.revisionOf) return null;
  return item.sourceObservationId || item.id || null;
}

function scopeReusedListingIds(rows) {
  const firstLinks = new Map();
  const reused = new Set();
  for (const row of rows) {
    const id = eventListingSourceId(row);
    const link = id && listingLink(row, true);
    if (!link) continue;
    if (!firstLinks.has(id)) firstLinks.set(id, link);
    else if (firstLinks.get(id) !== link) reused.add(id);
  }
  return rows.map(row => {
    const sourceObservationId = eventListingSourceId(row);
    if (!reused.has(sourceObservationId) || row.sourceObservationId || !listingLink(row, true)) return row;
    const { occurrenceKey, ...unkeyed } = row;
    const scoped = { ...row, sourceObservationId };
    // Recalculate only an old generated key. Explicit persisted keys still
    // represent their original identities.
    if (occurrenceKey === upAheadOccurrenceKey(unkeyed)) delete scoped.occurrenceKey;
    return scoped;
  });
}

export function mergeUpAheadItems(items, { preferEventCategory = false } = {}) {
  const merged = [];
  const context=createOccurrenceComparison();
  const matches=preferEventCategory?context.display:context.same;
  const revision=(a,b)=>compareRevision(a,b,context);
  // Process stable lineages first, so an older revision cannot bridge two
  // independent occurrences through a common article alias.
  const rows = scopeReusedListingIds((items || []).filter(Boolean));
  for (const row of rows.sort(revision)) {
    if (!row || !upAheadIdentityKeys(row).length) continue;
    const item = { ...row, occurrenceKey: upAheadOccurrenceKey(row) };
    const index = merged.findIndex(existing=>matches(existing,item));
    if (index < 0) { merged.push(item); continue; }
    const existing = merged[index];
    let latest = revision(item, existing) > 0 ? item : existing;
    if (preferEventCategory && item.category !== existing.category) {
      const priority = x => Number(isUpAheadItemActive(x)) * 2 + Number(['events','movies','festivals','sports'].includes(x.category));
      if (priority(item) !== priority(existing)) latest = priority(item) > priority(existing) ? item : existing;
    }
    merged[index] = combineOccurrence(existing,item,latest);
  }
  // A later same-slot duplicate may have arrived before its authoritative
  // reschedule. Resolve only rows that still describe the same occurrence.
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i=0;i<merged.length;i++) for (let j=i+1;j<merged.length;j++) {
      if(!matches(merged[i],merged[j]))continue;
      const a=merged[i], b=merged[j], latest=revision(a,b)>=0?a:b;
      merged[i]=combineOccurrence(a,b,latest);
      merged.splice(j,1); changed=true; break outer;
    }
  }
  const occurrences=new Map();
  for(const row of merged)occurrences.set(row.occurrenceKey,(occurrences.get(row.occurrenceKey)||0)+1);
  for(const row of merged)if(occurrences.get(row.occurrenceKey)>1&&categoryKey(row)==='event'){
    row.occurrenceKey='event-slot:'+JSON.stringify([row.occurrenceKey,upAheadDateKey(row),startKey(row),textKey(row.city||row.locationCanonical||row.region),textKey(row.venue||row.venueName||row.address),row.sessionId||'',occurrenceLink(row.link||row.url)||row.id||'']);
  }
  return merged.sort((a,b)=>(context.features(a).day||'').localeCompare(context.features(b).day||'') || upAheadOccurrenceKey(a).localeCompare(upAheadOccurrenceKey(b)));
}
