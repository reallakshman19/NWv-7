// The day an event happened, from the words of the report and the publisher's clock.
import settings from './settings/dates.json' with { type: 'json' };
import { extractDate } from '../../utils/dateExtractor.js';
import { firstWording } from './text.js';
import { trace } from './trace.js';

const FILE = { file: 'dates.json', version: settings.version };
const DAY = 86_400_000;
const NOT_DAYS = new RegExp(settings.notDays.words, 'g');
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY = /\b(?:(on|last|this|next|coming|by|from|until|till|since)\s+)?(?:(?:early|late)\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b(?:\s+(?:morning|afternoon|evening|night))?/gi;
const NUMERIC = /(?<![\d/.-])(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?![\d/-])/;

export const hostOf = url => (/^https?:\/\/(?:www\.)?([^/?#]+)/i.exec(String(url || ''))?.[1] || '').toLowerCase();
const key = ms => new Date(ms).toISOString().slice(0, 10);

/** Hours from UTC where the report was written. */
export const zoneOf = (story = {}) => settings.publisherZone[hostOf(story.url)] ?? settings.sectionZone[story.section] ?? settings.sectionZone[story.sourceSection] ?? 0;

const sentenceAround = (text, at) => {
  const from = Math.max(text.lastIndexOf('. ', at) + 1, 0);
  const to = text.indexOf('. ', at);
  return { before: text.slice(from, at), all: text.slice(from, to < 0 ? undefined : to) };
};

/** { start, end, basis, text } with days as YYYY-MM-DD, or null when the text states no day. */
export function readDate(written, publishedAt, { zone = 0, monthFirst = false } = {}) {
  const text = String(written || '').replace(NOT_DAYS, ' ');
  const stamp = typeof publishedAt === 'number' ? publishedAt : Date.parse(publishedAt);
  if (!text || !Number.isFinite(stamp) || stamp <= 0) return null;
  const local = stamp + zone * 3_600_000;
  const today = Date.parse(key(local));
  const at = (days, basis, words) => ({ start: key(today + days * DAY), end: key(today + days * DAY), basis, text: words.trim() });

  const numeric = NUMERIC.exec(text);
  if (numeric) {
    const [, one, , two, rawYear] = numeric;
    const year = Number(rawYear) < 100 ? 2000 + Number(rawYear) : Number(rawYear);
    const read = (day, month) => { const ms = Date.UTC(year, month - 1, day); const date = new Date(ms); return month >= 1 && month <= 12 && date.getUTCDate() === Number(day) && date.getUTCMonth() === month - 1 ? ms : null; };
    const dayFirst = read(Number(one), Number(two));
    const monthFirstDay = read(Number(two), Number(one));
    if (dayFirst !== null || monthFirstDay !== null) {
      // Both readings possible: the publisher's habit decides, unless only the other one is near the report.
      const order = monthFirst ? [monthFirstDay, dayFirst] : [dayFirst, monthFirstDay];
      const possible = order.filter(ms => ms !== null);
      const close = possible.filter(ms => Math.abs(ms - today) <= 45 * DAY);
      const ms = close.includes(possible[0]) || !close.length ? possible[0] : close[0];
      return { start: key(ms), end: key(ms), basis: possible.length > 1 && dayFirst !== monthFirstDay ? 'number date, order chosen' : 'number date', text: numeric[0] };
    }
  }

  const reference = new Date(today).toISOString();
  const named = extractDate(text, reference, { allowRelative: false }) || extractNamed(text, reference);
  if (named?.startKey) return { start: named.startKey, end: named.endKey || named.startKey, basis: named.type, text: named.matchedText };

  for (const hit of text.matchAll(WEEKDAY)) {
    const lead = (hit[1] || '').toLowerCase();
    const short = hit[2].toLowerCase().slice(0, 3);
    // "Sun" and "Sat" are words too.
    if (hit[2].length <= 3 && !lead) continue;
    const { before, all } = sentenceAround(text, hit.index);
    const back = (new Date(today).getUTCDay() - WEEKDAYS.findIndex(day => day.startsWith(short)) + 7) % 7;
    const ahead = (7 - back) % 7;
    if (lead === 'next') return at(ahead || 7, 'weekday ahead', hit[0]);
    if (['coming', 'by', 'until', 'till'].includes(lead)) return at(ahead, 'weekday ahead', hit[0]);
    if (lead === 'last') return at(-(back || 7), 'weekday before', hit[0]);
    const future = firstWording(settings.future, before.slice(-90)) || (lead === 'from' ? { wording: 'from' } : null);
    const past = firstWording(settings.past, all);
    if (future && !(past && /^(?:was|were|had|killed|died|dead|arrested|broke out|crashed|collapsed)$/i.test(past.text))) return at(ahead, 'weekday ahead', hit[0]);
    return at(-back, back ? 'weekday before' : 'weekday today', hit[0]);
  }
  const relative = /\b(tomorrow|yesterday|today|tonight|last night|this (?:morning|evening|afternoon))\b/i.exec(text.replace(/\b(?:india|usa|world|business|oman|tamil nadu) today\b/gi, ''));
  if (relative) return at(/tomorrow/i.test(relative[1]) ? 1 : /yesterday|last night/i.test(relative[1]) ? -1 : 0, 'relative day', relative[0]);
  return null;
}

/** "December 27" without a year: extractDate reads it only with relative words allowed, so ask for it alone. */
function extractNamed(text, reference) {
  const month = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
  const found = new RegExp(`\\b(?:\\d{1,2}(?:st|nd|rd|th)?(?:\\s*(?:to|and|[-–])\\s*\\d{1,2}(?:st|nd|rd|th)?)?\\s+(?:${month})\\b\\.?|(?:${month})\\b\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:\\s*(?:to|[-–])\\s*\\d{1,2}(?:st|nd|rd|th)?)?(?![\\d,]*\\d))`, 'i').exec(text);
  if (!found) return null;
  // "may 5" is rarely a date in running text unless it is written as a name.
  if (/^may\b/.test(found[0])) return null;
  return extractDate(found[0].replace(/\s+and\s+/, ' to '), reference, { allowRelative: true });
}

/** The day a story speaks of: headline first, then summary. */
export function dateStory({ title, summary }, story = {}) {
  const options = { zone: zoneOf(story), monthFirst: settings.monthFirst.includes(hostOf(story.url)) };
  const fromTitle = readDate(title, story.publishedAt, options);
  const found = fromTitle || readDate(summary, story.publishedAt, options);
  return { date: found, trace: [trace('date', FILE, found ? (found.start === found.end ? found.start : `${found.start} to ${found.end}`) : 'no day stated', found ? `"${found.text}" in the ${fromTitle ? 'headline' : 'summary'}, ${found.basis}` : '')] };
}

export const DATES_SETTINGS = FILE;
