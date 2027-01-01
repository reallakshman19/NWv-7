// Whether two reports are about one event.
import settings from './settings/grouping.json' with { type: 'json' };
import { storyWords, headlineFacts, headlinesConflict } from '../storyGrouping.js';
import { newsUrl } from '../newsStoryIdentity.js';
import { independentReportingOrigins } from '../breakingNewsIntelligence.js';
import { kmBetween, placesFit, holds } from './places.js';
import { firstWording } from './text.js';
import { trace } from './trace.js';

const FILE = { file: 'grouping.json', version: settings.version };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const COMMON = new Set(settings.commonNames.map(name => name.toLowerCase()));

/** Capitalised words that are not the first word of a Title Case headline: people, bodies, products. */
function namesIn(title, placeWords) {
  const words = title.match(/[\p{L}\p{N}][\p{L}\p{N}'.&-]*/gu) || [];
  const capitals = words.filter(word => /^\p{Lu}/u.test(word)).length;
  const titleCase = capitals / Math.max(1, words.length) > 0.7;
  return new Set(words.filter((word, at) => /^\p{Lu}/u.test(word) && (at > 0 || /^\p{Lu}{2,}$/u.test(word)) && word.length > 2 && !titleCase)
    .map(word => word.toLowerCase().replace(/'s$/, '')).filter(word => !COMMON.has(word) && !placeWords.has(word)));
}

/** Everything the pair rules need, read once per story. */
export function prepareReport(reading) {
  const { text, event, where, when, story } = reading;
  const facts = headlineFacts(text.title);
  const placeWords = new Set(where.title.flatMap(place => place.name.toLowerCase().split(/\s+/)));
  return {
    reading, url: newsUrl(story), at: Number(story.publishedAt) || 0, facts,
    words: new Set(storyWords(text.title)), lead: new Set(storyWords(text.summary.slice(0, settings.summaryLength))),
    names: namesIn(text.title, placeWords),
    // A day still to come, or one the summary mentions in passing, does not date the event.
    day: when.date && when.date.start === when.date.end ? when.date.start : null,
    several: Boolean(firstWording(settings.severalEvents, text.title)),
    family: event.family, toll: event.toll, place: where.place, placeFrom: where.from,
  };
}

function weights(reports) {
  const seen = new Map();
  for (const { words, lead } of reports) for (const word of new Set([...words, ...lead])) seen.set(word, (seen.get(word) || 0) + 1);
  return word => Math.min(3, Math.log((reports.length + 2) / ((seen.get(word) || 0) + 0.5)));
}

function alikeness(a, b, weigh) {
  const dot = (x, y) => { let sum = 0; for (const word of x) if (y.has(word)) sum += weigh(word) ** 2; return sum; };
  const size = x => Math.sqrt([...x].reduce((sum, word) => sum + weigh(word) ** 2, 0)) || 1;
  const title = dot(a.words, b.words) / (size(a.words) * size(b.words));
  const all = new Set([...a.words, ...a.lead]);
  const other = new Set([...b.words, ...b.lead]);
  const whole = a.lead.size && b.lead.size ? dot(all, other) / (size(all) * size(other)) : title;
  return Math.max(title, (1 - settings.summaryShare) * title + settings.summaryShare * whole);
}

const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
const named = report => report.place && report.placeFrom !== 'publisher section' && report.place.kind !== 'country';

/** A reason why two reports cannot be one event, or ''. */
function contradiction(a, b, alike) {
  if (a.at && b.at && Math.abs(a.at - b.at) > settings.maxHoursApart * HOUR) return 'published too far apart';
  if (a.several !== b.several) return 'one report covers several events';
  if (a.day && b.day && a.family.join !== 'none' && b.family.join !== 'none' && daysApart(a.day, b.day) > settings.maxDaysApart) return `other day: ${a.day} and ${b.day}`;
  if (named(a) && named(b) && !placesFit(a.place, b.place)) {
    // A report may name several places; any shared one will do.
    const all = report => [...report.reading.where.title, ...report.reading.where.summary].filter(place => place.kind !== 'country');
    if (!all(a).some(one => all(b).some(two => one.kind !== 'state' && two.kind !== 'state' && placesFit(one, two)))) return `other place: ${a.place.name} and ${b.place.name}`;
  }
  if (a.place && b.place && a.place.country !== b.place.country && a.family.join !== 'none' && a.family === b.family && !(holds(a.place, b.place) || holds(b.place, a.place))) {
    const countries = report => new Set([...report.reading.where.title, ...report.reading.where.summary].map(place => place.country));
    if (![...countries(a)].some(code => countries(b).has(code))) return `other country: ${a.place.country} and ${b.place.country}`;
  }
  if (a.family.join !== 'none' && b.family.join !== 'none' && a.family.kind !== b.family.kind && alike < settings.sameWording) return `other kind of event: ${a.family.id} and ${b.family.id}`;
  const [low, high] = [a.toll, b.toll].map(toll => (toll.stated ? toll.dead : 0)).sort((x, y) => x - y);
  if (a.family.join === 'exact' && low >= 2 && high > low * settings.tollRatio) return `other toll: ${low} and ${high}`;
  return headlinesConflict(a.facts, b.facts) ? 'headlines report different things' : '';
}

/** { same, rule, detail, strength } for one pair. */
export function compareReports(a, b, weigh) {
  if (a.url && a.url === b.url) return { same: true, rule: 'same article', detail: '', strength: 2 };
  const alike = alikeness(a, b, weigh);
  const sameFamily = a.family === b.family && a.family.join !== 'none';
  const shared = [...a.names].filter(name => b.names.has(name));
  const couldJoin = alike >= settings.sharedNamesAlike || sameFamily;
  if (!couldJoin) return { same: false, rule: 'little in common', detail: `alike ${alike.toFixed(2)}`, strength: 0, alike };
  const against = contradiction(a, b, alike);
  if (against) return { same: false, conflict: true, rule: against, detail: `alike ${alike.toFixed(2)}`, strength: 0, alike };
  const yes = (rule, detail, strength) => ({ same: true, rule, detail, strength, alike });
  if (alike >= settings.sameWording) return yes('same wording', `alike ${alike.toFixed(2)}`, 1 + alike);
  const fit = a.place && b.place && placesFit(a.place, b.place);
  const places = fit ? `${a.place.name} and ${b.place.name}, ${kmBetween(a.place, b.place)} km` : '';
  const near = fit && Math.max(a.place.km, b.place.km) <= settings.nearPlaceKm;
  const sameToll = a.toll.stated && b.toll.stated && a.toll.dead === b.toll.dead && a.toll.dead > 1;
  if (sameFamily && fit && !a.several && !b.several) {
    const fact = `${a.family.id}, ${places}${a.day && b.day ? `, ${a.day} and ${b.day}` : ''}${sameToll ? `, ${a.toll.dead} dead in both` : ''}`;
    if (a.family.join === 'rare' && alike >= settings.rareEventAlike && (near || sameToll || named(a) && named(b) || alike >= settings.widePlaceAlike)) return yes('same kind of rare event, place and time', fact, 1 + alike);
    if (a.family.join === 'exact' && alike >= settings.eventAlike && near && (sameToll || alike >= settings.widePlaceAlike)) return yes('same kind of event, near place', fact, 0.9 + alike);
    if (a.family.join === 'exact' && sameToll && named(a) && named(b) && alike >= settings.eventAlike) return yes('same kind of event, place and toll', fact, 0.9 + alike);
  }
  if (alike >= settings.sameWordingWithPlace && fit && a.place.kind !== 'country' && a.family === b.family) return yes('similar wording, same place and kind', `alike ${alike.toFixed(2)}, ${places}`, 0.6 + alike);
  if (alike >= settings.sharedNamesAlike && shared.length >= settings.sharedNames) return yes('similar wording, same names', `alike ${alike.toFixed(2)}, ${shared.slice(0, 4).join(', ')}`, 0.6 + alike);
  return { same: false, rule: 'not enough in common', detail: `alike ${alike.toFixed(2)}`, strength: 0, alike };
}

/** Groups of readings, each with its links, its publishers and why it was joined. */
export function groupReadings(readings) {
  const reports = readings.map(prepareReport);
  const weigh = weights(reports);
  const pairs = [];
  const against = new Set();
  const key = (i, j) => (i < j ? i * reports.length + j : j * reports.length + i);
  const linked = new Map();
  for (let i = 0; i < reports.length; i += 1) for (let j = i + 1; j < reports.length; j += 1) {
    const result = compareReports(reports[i], reports[j], weigh);
    if (result.same) { pairs.push({ i, j, ...result }); linked.set(key(i, j), result); } else if (result.conflict) against.add(key(i, j));
  }
  pairs.sort((a, b) => b.strength - a.strength || a.i - b.i || a.j - b.j);
  const groupOf = reports.map((_, index) => ({ members: [index], links: [] }));
  for (const { i, j, rule, detail } of pairs) {
    const [a, b] = [groupOf[i], groupOf[j]];
    const why = { from: i, to: j, rule, detail };
    if (a === b) continue;
    let stray = 0;
    let links = 0;
    for (const one of a.members) for (const two of b.members) { if (against.has(key(one, two))) stray += 1; if (linked.has(key(one, two))) links += 1; }
    const total = a.members.length * b.members.length;
    // One odd link must not chain two stories together.
    if (rule !== 'same article' && (stray > total * settings.strayConflicts || links < Math.ceil(Math.min(a.members.length, b.members.length) * Math.max(a.members.length, b.members.length) * settings.linksNeeded / (a.members.length > 3 && b.members.length > 3 ? 2 : 1)))) continue;
    a.members.push(...b.members);
    a.links.push(...b.links, why);
    for (const member of b.members) groupOf[member] = a;
  }
  return [...new Set(groupOf)].map(({ members, links }) => {
    const rows = members.map(index => readings[index]);
    const publishers = independentReportingOrigins(rows.map(row => ({ ...row.story, title: row.text.title, summary: row.text.summary })));
    return {
      members: rows, publishers,
      links: links.map(({ from, to, rule, detail }) => ({ from: readings[from].id, to: readings[to].id, rule, detail })),
      trace: [trace('group', FILE, rows.length > 1 ? `${rows.length} reports of one event` : 'no other report found', [links[0]?.rule, publishers.length ? `publishers: ${publishers.join(', ')}` : ''].filter(Boolean).join('; '))],
    };
  });
}

export const GROUPING_SETTINGS = FILE;
