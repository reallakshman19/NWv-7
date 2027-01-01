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
const ACTORS = new Set(settings.commonActors.map(name => name.toLowerCase()));
const COMMON = new Set(settings.commonNames.map(name => name.toLowerCase()));

const bare = word => word.toLowerCase().replace(/'s?$/, '');
const WORD = /[\p{L}][\p{L}\p{N}'.&-]*/gu;
const isTitleCase = text => { const words = (text.match(WORD) || []).filter(word => word.length > 3); return words.length > 3 && words.filter(word => /^\p{Lu}/u.test(word)).length / words.length > 0.75; };

/** Names, learned from the edition itself: words that running text writes with a capital and never without. */
function learnNames(readings) {
  const upper = new Map();
  const lower = new Map();
  const count = (map, word) => map.set(word, (map.get(word) || 0) + 1);
  for (const { text } of readings) for (const part of [text.title, text.summary]) {
    if (isTitleCase(part)) continue;
    for (const sentence of part.split(/[.!?:;]\s+|["|]/)) (sentence.match(WORD) || []).forEach((word, at) => {
      if (/^\p{Ll}/u.test(word)) count(lower, bare(word)); else if (at) count(upper, bare(word));
    });
  }
  return new Set([...upper].filter(([word, times]) => word.length > 2 && times > 4 * (lower.get(word) || 0) && !COMMON.has(word)).map(([word]) => word));
}

const WEAK = new Set(settings.weakWords.flatMap(word => [word, ...storyWords(word)]));
const TALKS = new Set(settings.talks.words.flatMap(word => [word, ...storyWords(word)]));
const SAME = new Map(Object.entries(settings.sameWords).flatMap(([word, others]) => [[storyWords(word)[0] ?? word, word], ...others.split(' ').map(other => [storyWords(other)[0] ?? other, word])]));
const ACTOR_WORDS = new Set(settings.commonActors.flatMap(name => storyWords(name)));
const wordsOf = text => storyWords(text).map(word => SAME.get(word) ?? word);

/** Everything the pair rules need, read once per story. */
export function prepareReport(reading, known = learnNames([reading])) {
  const { text, event, where, when, story } = reading;
  const facts = headlineFacts(text.title);
  // Countries, states and cities are weak names: many stories share them. "Mekedatu" is a strong one.
  const wide = new Set([...where.title, ...where.summary].filter(place => place.km > settings.nameplaceKm).flatMap(place => place.name.toLowerCase().split(/\s+/)));
  return {
    reading, url: newsUrl(story), at: Number(story.publishedAt) || 0, facts,
    // The family counts as a word: "bus accident" and "road mishap" then share one.
    words: new Set([...wordsOf(text.title), ...(event.family.join === 'none' ? [] : [`~${event.family.id}`])]), lead: new Set(wordsOf(text.summary.slice(0, settings.summaryLength))),
    names: new Set((text.title.match(WORD) || []).map(bare).filter(word => known.has(word) && !wide.has(word) && !ACTORS.has(word))),
    countries: new Set([...where.pointers, ...where.title].map(place => place.country)),
    // "436 schemes" and "436 vision statements": an unusual number is a fact of its own. Years and round counts are not.
    numbers: new Set((text.title.replace(/(\d),(\d)/g, '$1$2').match(/\d+(?:\.\d+)?/g) || []).filter(number => number.length > 2 && !/^(?:19|20)\d\d$/.test(number) && !/^\d0+$/.test(number))),
    // A day still to come, or one the summary mentions in passing, does not date the event.
    day: when.date && when.date.start === when.date.end ? when.date.start : null,
    several: Boolean(firstWording(settings.severalEvents, text.title)), strikers: strikersOf(reading),
    live: /\blive\b/i.test(text.title), template: settings.templates.families.includes(event.family.id) || Boolean(firstWording(settings.templates.words, text.title)),
    family: event.family, toll: event.toll, place: where.place, placeFrom: where.from,
  };
}

/** The same for a whole edition, with the names learned from all of it. */
export function prepareReports(readings) {
  const known = learnNames(readings);
  return readings.map(reading => prepareReport(reading, known));
}

function weights(reports) {
  const seen = new Map();
  const titles = new Map();
  for (const { names } of reports) for (const name of names) titles.set(name, (titles.get(name) || 0) + 1);
  for (const { words, lead } of reports) for (const word of new Set([...words, ...lead])) seen.set(word, (seen.get(word) || 0) + 1);
  const weigh = word => Math.min(3, Math.log((reports.length + 2) / ((seen.get(word) || 0) + 0.5))) * (WEAK.has(word) ? settings.weakWeight : 1);
  weigh.mentions = name => titles.get(name) || 0;
  const inTitles = new Map();
  for (const { words } of reports) for (const word of words) inTitles.set(word, (inTitles.get(word) || 0) + 1);
  weigh.headlines = word => inTitles.get(word) || 0;
  return weigh;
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

/** The countries that the headline names as the one who strikes: "Russian attacks kill 13", "Ukraine strikes a plant". */
const attacker = new RegExp(settings.attacker.follows, 'i');
const notAttacker = new RegExp(settings.attacker.notAfter, 'i');
const strikersOf = ({ where }) => new Set(where.written.filter(({ place, before, after }) => place.kind === 'country' && attacker.test(after) && !notAttacker.test(before)).map(({ place }) => place.country));
const wholeAndPart = (a, b) => [a, b].every(report => settings.wholeAndPart.families.includes(report.family.id) && report.placeFrom === 'headline') && a.place.country === b.place.country && [a, b].filter(report => report.place.kind === 'country').length === 1;

const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
const named = report => report.place && report.placeFrom !== 'publisher section' && report.place.kind !== 'country';

const related = (one, two) => settings.relatedFamilies.some(list => list.includes(one) && list.includes(two));

/** A reason why two reports cannot be one event, or ''. */
function contradiction(a, b, alike) {
  if (a.at && b.at && Math.abs(a.at - b.at) > settings.maxHoursApart * HOUR) return 'published too far apart';
  // Daily price lists and notices are cut from one template: gold in one town, diesel in another.
  if (a.template && b.template && alike < settings.templates.alike) return 'one template, two stories';
  if (a.several !== b.several) return 'one report covers several events';
  if (a.day && b.day && a.family.join !== 'none' && b.family.join !== 'none' && daysApart(a.day, b.day) > settings.maxDaysApart) return `other day: ${a.day} and ${b.day}`;
  // A live page moves from place to place, and a storm with a name is one storm wherever it is.
  const moving = a.live || b.live || (a.family === b.family && a.family.id === 'cyclone' && [...a.names].some(name => b.names.has(name)));
  if (!moving && named(a) && named(b) && !placesFit(a.place, b.place)) {
    // A report may name several places; any shared one will do.
    const all = report => [...report.reading.where.title, ...report.reading.where.summary].filter(place => place.kind !== 'country');
    if (!all(a).some(one => all(b).some(two => placesFit(one, two)))) return `other place: ${a.place.name} and ${b.place.name}`;
  }
  if (!moving && a.place && b.place && a.place.country !== b.place.country && a.family.join !== 'none' && a.family === b.family && !(holds(a.place, b.place) || holds(b.place, a.place))) {
    const countries = report => new Set([...report.reading.where.title, ...report.reading.where.summary].map(place => place.country));
    if (![...countries(a)].some(code => countries(b).has(code))) return `other country: ${a.place.country} and ${b.place.country}`;
  }
  if (!moving && a.strikers.size && b.strikers.size && ![...a.strikers].some(code => b.strikers.has(code))) return `other side strikes: ${[...a.strikers]} and ${[...b.strikers]}`;
  if (wholeAndPart(a, b)) return `one for the whole country, one for a part: ${a.place.name} and ${b.place.name}`;
  // "Brunei's sultan appoints ministers" and "Tamil Nadu government appoints ministers".
  if (a.placeFrom === 'headline' && b.placeFrom === 'headline' && a.place.country !== b.place.country && alike < settings.otherCountryAlike && ![...a.countries].some(code => b.countries.has(code))) return `other country in the headline: ${a.place.country} and ${b.place.country}`;
  if (a.family.join !== 'none' && b.family.join !== 'none' && a.family.kind !== b.family.kind && !related(a.family.id, b.family.id) && alike < settings.sameWording) return `other kind of event: ${a.family.id} and ${b.family.id}`;
  const [low, high] = [a.toll, b.toll].map(toll => (toll.stated ? toll.dead : 0)).sort((x, y) => x - y);
  if (a.family.join === 'exact' && low >= 2 && high > low * settings.tollRatio) return `other toll: ${low} and ${high}`;
  // The headline rules come from sport, products and companies; an accident has none of those.
  return a.family.join === 'none' && b.family.join === 'none' && headlinesConflict(a.facts, b.facts) ? 'headlines report different things' : '';
}

// A harm without a family of its own may be any accident: "3 workers die", "Three die from asphyxiation".
const alikeFamilies = (one, two) => one.join !== 'none' && (one === two || (one.kind === two.kind && (one.id === 'harm' || two.id === 'harm')));

/** { same, rule, detail, strength } for one pair. */
export function compareReports(a, b, weigh) {
  const { mentions } = weigh;
  if (a.url && a.url === b.url) return { same: true, rule: 'same article', detail: '', strength: 2 };
  const alike = alikeness(a, b, weigh);
  const sameFamily = alikeFamilies(a.family, b.family);
  const shared = [...a.names].filter(name => b.names.has(name));
  const numbers = [...a.numbers].filter(number => b.numbers.has(number));
  const placeWords = new Set([...a.reading.where.title, ...b.reading.where.title].flatMap(place => wordsOf(place.name)));
  const words = [...a.words].filter(word => b.words.has(word) && !shared.includes(word) && !/^~/.test(word) && !COMMON.has(word) && !WEAK.has(word));
  const strong = words.filter(word => !placeWords.has(word));
  const once = settings.oneAtATime;
  const oneOfItsKind = a.family === b.family && alike >= Math.min(once.world[a.family.id] ?? Infinity, once.place[a.family.id] ?? Infinity);
  const couldJoin = oneOfItsKind || shared.length > 0 && alike >= settings.oneNameAlike || alike >= settings.sharedNumberAlike && numbers.length > 0 || alike >= settings.sharedNamesAlike || sameFamily || alike >= settings.talks.alike && [...a.countries].filter(code => b.countries.has(code)).length > 1;
  if (!couldJoin) return { same: false, rule: 'little in common', detail: `alike ${alike.toFixed(2)}`, strength: 0, alike };
  const against = contradiction(a, b, alike);
  if (against) return { same: false, conflict: true, rule: against, detail: `alike ${alike.toFixed(2)}`, strength: 0, alike };
  const yes = (rule, detail, strength) => ({ same: true, rule, detail, strength, alike });
  if (alike >= settings.sameWording) return yes('same wording', `alike ${alike.toFixed(2)}`, 1 + alike);
  const inBoth = a.reading.where.title.find(one => one.kind !== 'country' && b.reading.where.title.some(two => two.key === one.key));
  const fit = Boolean(inBoth || (a.place && b.place && placesFit(a.place, b.place)));
  const places = inBoth ? `${inBoth.name} in both` : fit ? `${a.place.name} and ${b.place.name}, ${kmBetween(a.place, b.place)} km` : '';
  if (a.family === b.family && alike >= (once.world[a.family.id] ?? (fit ? once.place[a.family.id] : undefined) ?? Infinity)) return yes('one of its kind at a time', `${a.family.id}, alike ${alike.toFixed(2)}`, 0.7 + alike);
  const near = fit && Math.max(a.place.km, b.place.km) <= settings.nearPlaceKm;
  const sameToll = a.toll.stated && b.toll.stated && a.toll.dead === b.toll.dead && a.toll.dead > 1;
  if (sameFamily && fit && !a.several && !b.several) {
    const fact = `${a.family.id}, ${places}${a.day && b.day ? `, ${a.day} and ${b.day}` : ''}${sameToll ? `, ${a.toll.dead} dead in both` : ''}`;
    if (a.family.join === 'rare' && alike >= settings.rareEventAlike && (near || sameToll || named(a) && named(b) || alike >= settings.widePlaceAlike)) return yes('same kind of rare event, place and time', fact, 1 + alike);
    if (a.family.join === 'exact' && alike >= settings.eventAlike && near && (sameToll || alike >= settings.widePlaceAlike)) return yes('same kind of event, near place', fact, 0.9 + alike);
    if (a.family.join === 'exact' && sameToll && named(a) && named(b) && alike >= settings.eventAlike) return yes('same kind of event, place and toll', fact, 0.9 + alike);
  }
  if (alike >= (settings.eventKinds.includes(a.family.kind) ? settings.sameWordingWithPlace : settings.sameTopicWithPlace) && fit && a.place.kind !== 'country' && a.family === b.family) return yes('similar wording, same place and kind', `alike ${alike.toFixed(2)}, ${places}`, 0.6 + alike);
  if (alike >= settings.sharedNamesAlike && shared.length >= settings.sharedNames && (words.length || shared.length > settings.sharedNames)) return yes('similar wording, same names', `alike ${alike.toFixed(2)}, ${shared.slice(0, 4).join(', ')}`, 0.6 + alike);
  // One name that only this story uses, and something else in common.
  if (shared.length > 1 && (words.length || shared.length > 2) && alike >= settings.oneNameAlike) return yes('same names', `${shared.slice(0, 4).join(', ')}, alike ${alike.toFixed(2)}`, 0.5 + alike);
  if (shared.length && words.length && alike >= settings.oneNameAlike && a.family.kind === b.family.kind) return yes('same name and kind', `${shared[0]}, ${words.slice(0, 3).join(', ')}, alike ${alike.toFixed(2)}`, 0.5 + alike);
  // A name that several headlines of the day use, such as the person the story is about.
  const burst = shared.find(name => mentions(name) >= settings.burstMentions);
  if (burst && words.length && alike >= settings.burstAlike) return yes('name in the news', `${burst}, ${words.slice(0, 3).join(', ')}, alike ${alike.toFixed(2)}`, 0.5 + alike);
  // Few stories come from a country that is not among the busy ones.
  const quiet = a.place && b.place && a.place.country === b.place.country && a.placeFrom === 'headline' && b.placeFrom === 'headline' && !settings.busyCountries.includes(a.place.country);
  if (quiet && alike >= (a.family.kind === b.family.kind ? settings.quietCountryAlike : settings.quietCountryAlike + 0.05)) return yes('similar wording, same country', `${a.place.country}, alike ${alike.toFixed(2)}`, 0.5 + alike);
  // One round of strikes between the same two countries.
  const sides = [...a.countries].filter(code => b.countries.has(code));
  if (settings.sameRound.families.includes(a.family.id) && settings.sameRound.families.includes(b.family.id) && sides.length > 1 && alike >= (a.toll.stated !== b.toll.stated ? settings.sameRound.alikeWhenOneCounts : settings.sameRound.alike) && Math.abs(a.at - b.at) <= settings.sameRound.hours * HOUR) return yes('same strikes between two countries', sides.join(' and '), 0.5 + alike);
  const { talks } = settings;
  if (sides.length > 1 && [a, b].every(one => talks.kinds.includes(one.family.kind)) && [...TALKS].some(word => a.words.has(word) && b.words.has(word)) && alike >= talks.alike && Math.abs(a.at - b.at) <= talks.hours * HOUR) return yes('same talks between two countries', `${sides.join(' and ')}, alike ${alike.toFixed(2)}`, 0.5 + alike);
  const kin = a.family.kind === b.family.kind || related(a.family.id, b.family.id);
  if (kin && (fit || a.family.join === 'none' || a.family !== b.family) && strong.length + shared.length >= settings.sharedWordsAlike.words && alike >= settings.sharedWordsAlike.alike) return yes('same kind, several strong words', `${[...shared, ...strong].slice(0, 4).join(', ')}, alike ${alike.toFixed(2)}`, 0.5 + alike);
  const own = strong.filter(word => !ACTORS.has(word) && !ACTOR_WORDS.has(word));
  const rare = own.length > 1 && own.find(word => word.length > 4 && weigh.headlines(word) <= settings.rareWord.headlines && !/\d/.test(word));
  const plain = [a, b].every(one => one.family.join === 'none' && !settings.rareWord.notFamilies.includes(one.family.id));
  if (rare && plain && alike >= settings.rareWord.alike && sides.length) return yes('a rare word in both headlines', `${rare}, alike ${alike.toFixed(2)}`, 0.4 + alike);
  if (inBoth && inBoth.km <= settings.nearPlaceKm && strong.length > 1 && alike >= settings.samePlaceInBoth.alike) return yes('same town in both headlines', `${inBoth.name}, ${strong.slice(0, 3).join(', ')}, alike ${alike.toFixed(2)}`, 0.5 + alike);
  if (sides.length > 1 && a.family.kind === b.family.kind && alike >= settings.twoCountriesAlike) return yes('same two countries, same kind', `${sides.join(' and ')}, alike ${alike.toFixed(2)}`, 0.5 + alike);
  if (numbers.length && alike >= settings.sharedNumberAlike && (fit || shared.length)) return yes('same unusual number', `${numbers.join(', ')}, alike ${alike.toFixed(2)}`, 0.5 + alike);
  return { same: false, rule: 'not enough in common', detail: `alike ${alike.toFixed(2)}`, strength: 0, alike };
}

/**
 * Second look: a headline worded in its own way belongs to a story when it shares
 * the words that the story's other headlines keep using. Words are counted per
 * story here, so a name that one story repeats stays a strong sign.
 */
function joinByCore(groups, reports, against, key) {
  const { core } = settings;
  let list = groups.map(group => ({ ...group }));
  const termsOf = group => {
    const count = new Map();
    for (const member of group.members) for (const word of reports[member].words) count.set(word, (count.get(word) || 0) + 1);
    return new Map([...count].map(([word, times]) => [word, times / group.members.length]));
  };
  for (const group of list) group.terms = termsOf(group);
  const spread = new Map();
  for (const { terms } of list) for (const word of terms.keys()) spread.set(word, (spread.get(word) || 0) + 1);
  const total = list.length;
  const weight = word => Math.min(core.rarityCap, Math.log((total + 2) / (Math.max(1, spread.get(word) || 1) + 0.5))) * (WEAK.has(word) ? core.weakWeight : 1);
  const size = terms => Math.sqrt([...terms].reduce((sum, [word, share]) => sum + (share * weight(word)) ** 2, 0)) || 1;
  const namesOf = group => new Set(group.members.flatMap(member => [...reports[member].names]));
  const closeness = (a, b) => {
    const shared = [...a.terms.keys()].filter(word => b.terms.has(word));
    if (shared.length < core.sharedWords) return null;
    const score = shared.reduce((sum, word) => sum + a.terms.get(word) * b.terms.get(word) * weight(word) ** 2, 0) / (size(a.terms) * size(b.terms));
    if (score < core.alike) return null;
    const names = [...namesOf(a)].filter(name => namesOf(b).has(name));
    const family = reports[a.members[0]].family;
    const place = a.members.some(one => b.members.some(two => named(reports[one]) && named(reports[two]) && reports[one].place.kind !== 'state' && placesFit(reports[one].place, reports[two].place)));
    if (score < core.alikeWithoutName && !names.length && !(place && family === reports[b.members[0]].family)) return null;
    let stray = 0;
    for (const one of a.members) for (const two of b.members) {
      if (against.has(key(one, two)) || contradiction(reports[one], reports[two], score)) stray += 1;
    }
    return stray > a.members.length * b.members.length * core.strayConflicts ? null : { score, shared, names };
  };
  for (;;) {
    let best = null;
    for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) {
      const pairKey = `${list[i].members[0]} ${list[i].members.length} ${list[j].members[0]} ${list[j].members.length}`;
      if (!seenPairs.has(pairKey)) seenPairs.set(pairKey, closeness(list[i], list[j]));
      const found = seenPairs.get(pairKey);
      if (found && (!best || found.score > best.found.score)) best = { i, j, found };
    }
    if (!best) break;
    const [a, b] = [list[best.i], list[best.j]];
    const joined = { members: [...a.members, ...b.members], links: [...a.links, ...b.links, { from: a.members[0], to: b.members[0], rule: 'shares the words the story keeps using', detail: `alike ${best.found.score.toFixed(2)}: ${best.found.shared.slice(0, 5).join(', ')}` }] };
    joined.terms = termsOf(joined);
    list = list.filter((_, at) => at !== best.i && at !== best.j);
    list.push(joined);
  }
  seenPairs.clear();
  return list;
}
const seenPairs = new Map();

/** Groups of readings, each with its links, its publishers and why it was joined. */
export function groupReadings(readings) {
  const reports = prepareReports(readings);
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
  const groups = joinByCore([...new Set(groupOf)], reports, against, key);
  return groups.map(({ members, links }) => {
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

/** For tests and reports: how two prepared reports compare inside a set of reports. */
export function explainPair(a, b, reports) {
  const { same, rule, detail } = compareReports(a, b, weights(reports));
  return { same, rule, detail };
}

/** Compares any two prepared reports with the word weights of the whole set. */
export function pairTester(reports) {
  const weigh = weights(reports);
  return (a, b) => compareReports(a, b, weigh);
}
