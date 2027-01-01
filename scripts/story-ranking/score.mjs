// Measures both rankings against the labels.
import { joinedToday } from './rankings.mjs';
import { muscatDay, useOfDay } from './editions.mjs';

const SECTIONS = ['topStories', 'world', 'india', 'chennai', 'trichy', 'muscat'];
const FEED = { world: 'world', india: 'india', chennai: 'tn', trichy: 'trichy', muscat: 'muscat' };
const BELONGS = { topStories: /./, world: /w/, india: /[icts]/, chennai: /[cts]/, trichy: /[cts]/, muscat: /[mo]/ };
const MAX_HOURS = { topStories: 12, world: 24, india: 24, chennai: 24, trichy: 24, muscat: 24 };
export const TARGETS = {
  precision: ['Joined reports that are one event', 0.95, 'min'], recall: ['Reports of one event that were joined', 0.85, 'min'],
  sameEvent: ['Cards that repeat an event already shown', 0.01, 'max'], sameArticle: ['Cards that repeat the same article', 0, 'max'],
  place: ['Place check right (Chennai, Trichy, Muscat)', 0.97, 'min'], kind: ['Kind of event right', 0.9, 'min'], dates: ['Stated days right', 0.98, 'min'],
  order: ['Right story ahead where two clearly differ', 0.85, 'min'], firstFive: ['Important stories among the first 5 (average)', 4, 'min'], major: ['Major events in the first 3 of their section', 0.98, 'min'],
};

class Tally {
  constructor() { this.hit = 0; this.all = 0; this.sections = {}; }
  add(hit, section = '', weight = 1) {
    for (const row of [this, section && (this.sections[section] ??= { hit: 0, all: 0 })]) if (row) { row.all += weight; if (hit) row.hit += weight; }
  }
}
const plain = title => title.toLowerCase().replace(/\W+/g, ' ').trim();

/** `results`: edition id -> rankEdition output. Returns { fresh, today, failures, notes }. */
export function scoreLabels(sheets, results) {
  const make = () => Object.fromEntries(Object.keys(TARGETS).map(name => [name, new Tally()]));
  const scores = { fresh: make(), today: make() };
  const failures = [];
  const notes = { unlabelledCards: 0, cards: 0, editions: new Set(), unsure: 0 };
  const fail = (measure, edition, detail, trace = []) => failures.push({ measure, edition, day: muscatDay(Number(edition) * 1000), detail, trace });

  for (const sheet of sheets) {
    if (sheet.type === 'pairs') { scorePairs(sheet, results, scores, fail, notes); continue; }
    if (sheet.type === 'dates') {
      for (const { edition, id, day } of sheet.rows) {
        const story = results.get(edition)?.stories.find(row => row.id === id);
        if (!story || !day || day === '?') { notes.unsure += 1; continue; }
        const found = story.day ? story.day.start : 'none';
        const right = found === day || Boolean(story.day && day !== 'none' && day >= story.day.start && day <= story.day.end);
        scores.fresh.dates.add(right);
        if (!right) fail('dates', edition, `${story.title} | ${story.summary.slice(0, 160)} -> ${found}, should be ${day}`, story.trace);
      }
      continue;
    }
    const result = results.get(sheet.edition);
    if (!result) continue;
    notes.editions.add(sheet.edition);
    const stories = new Map(result.stories.map(story => [story.id, story]));
    const label = id => sheet.stories.get(id);
    const eventOf = new Map(sheet.ids.map(id => [id, id]));
    for (const ids of sheet.same) { const from = new Set(ids.map(id => eventOf.get(id))); const to = eventOf.get(ids[0]); for (const [id, event] of eventOf) if (from.has(event)) eventOf.set(id, to); }
    const doubt = new Set(sheet.maybe.flatMap(ids => ids.flatMap(a => ids.map(b => `${eventOf.get(a)} ${eventOf.get(b)}`))));
    const titleOf = id => stories.get(id)?.title || result.today.titles[id] || id;

    // Grouping: every pair of labelled stories, without word-for-word copies.
    const ids = sheet.ids.filter(id => stories.has(id) && sheet.stories.has(id));
    for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) {
      const [a, b] = [stories.get(ids[i]), stories.get(ids[j])];
      if (plain(a.title) === plain(b.title)) continue;
      const truth = eventOf.get(a.id) === eventOf.get(b.id);
      const joined = { fresh: a.event === b.event, today: joinedToday(a, b) };
      if (!truth && doubt.has(`${eventOf.get(a.id)} ${eventOf.get(b.id)}`)) { if (joined.fresh) notes.unsure += 1; continue; }
      for (const side of ['fresh', 'today']) {
        if (joined[side]) scores[side].precision.add(truth);
        if (truth) scores[side].recall.add(joined[side]);
      }
      if (joined.fresh !== truth) fail(truth ? 'recall' : 'precision', sheet.edition, `${truth ? 'not joined' : 'wrongly joined'}: ${a.title} || ${b.title}`, [...a.trace.slice(0, 3), ...b.trace.slice(0, 3), ...result.links.filter(link => link.event === a.event && !truth).map(link => `link: ${titleOf(link.from).slice(0, 50)} ~ ${titleOf(link.to).slice(0, 50)}: ${link.rule} ${link.detail}`)]);
    }

    for (const id of ids) {
      const story = stories.get(id);
      const { kinds, where } = label(id);
      scores.fresh.kind.add(kinds.includes(story.kind));
      scores.today.kind.add(story.old.kinds.some(kind => kinds.includes(kind)));
      if (!kinds.includes(story.kind)) fail('kind', sheet.edition, `${story.title} -> ${story.kind} (${story.family}), should be ${kinds.join(' or ')}`, story.trace.slice(0, 1));
      if (!where) { notes.unsure += 1; continue; }
      for (const section of ['chennai', 'trichy', 'muscat']) {
        if (!story.feeds.includes(FEED[section])) continue;
        const truth = BELONGS[section].test(where);
        scores.fresh.place.add(story.places[section].ok === truth, section);
        if (section !== 'trichy') scores.today.place.add(story.old[section] === truth, section);
        if (story.places[section].ok !== truth) fail('place', sheet.edition, `${section}: ${story.title} -> ${story.places[section].ok ? 'accepted' : 'refused'}, ${story.places[section].reason}; the story is about ${where}`, story.trace.slice(1, 2));
      }
    }

    for (const side of ['fresh', 'today']) {
      const shown = result[side].shown;
      // Repeats among the visible cards.
      const events = new Map();
      const articles = new Set();
      for (const section of Object.keys(shown)) for (const id of shown[section]) {
        if (side === 'fresh') { notes.cards += 1; if (!label(id)) notes.unlabelledCards += 1; }
        const event = eventOf.get(id) || id;
        scores[side].sameArticle.add(articles.has(id));
        scores[side].sameEvent.add(events.has(event));
        if (events.has(event) && side === 'fresh') fail('sameEvent', sheet.edition, `${section}: ${titleOf(id)} || ${titleOf(events.get(event))}`);
        articles.add(id);
        if (!events.has(event)) events.set(event, id);
      }
      for (const section of SECTIONS) {
        const order = side === 'fresh' ? result.fresh.ranked[section].map(row => row.id) : result.today.ranked[section];
        const place = new Map();
        order.forEach((id, at) => { const event = eventOf.get(id) || id; if (!place.has(event)) place.set(event, at); });
        const five = (shown[section] || order).slice(0, 5);
        const good = id => { const row = label(id); return row ? row.level !== null && row.level >= 2 && BELONGS[section].test(row.where || '') : false; };
        if (five.length) {
          const missing = five.filter(id => !label(id)).length;
          if (!missing) scores[side].firstFive.add(true, section, 0);
          const tally = scores[side].firstFive;
          for (const row of [tally, tally.sections[section] ??= { hit: 0, all: 0 }]) { row.all += 1; row.hit += five.filter(good).length; }
          if (side === 'fresh') for (const id of five) if (!good(id)) fail('firstFive', sheet.edition, `${section}: ${titleOf(id)} (label ${label(id) ? `${label(id).level ?? '?'} ${label(id).where}` : 'missing'})`, result.fresh.ranked[section].find(row => row.id === id)?.trace);
        }
        // Each event once, with its highest label, when it belongs here and is recent enough.
        const pool = new Map();
        for (const id of ids) {
          const story = stories.get(id);
          const row = label(id);
          const inFeed = section === 'topStories' ? true : story.feeds.includes(FEED[section]);
          if (!inFeed || row.level === null || !BELONGS[section].test(row.where || '') || (result.now - story.at) / 3_600_000 > MAX_HOURS[section]) continue;
          const event = eventOf.get(id);
          if (!pool.has(event) || pool.get(event).level < row.level) pool.set(event, { level: row.level, id });
        }
        const rows = [...pool].map(([event, row]) => ({ event, ...row, at: place.has(event) ? place.get(event) : Infinity }));
        for (const high of rows) for (const low of rows) {
          if (high.level - low.level < 2 || Math.min(high.at, low.at) >= 10) continue;
          const right = high.at < low.at;
          scores[side].order.add(right, section);
          if (!right && side === 'fresh') fail('order', sheet.edition, `${section}: "${titleOf(low.id)}" (label ${low.level}, place ${low.at + 1}) is ahead of "${titleOf(high.id)}" (label ${high.level}, ${high.at === Infinity ? `not listed: ${stories.get(high.id).dropped[section] || 'no reason kept'}` : `place ${high.at + 1}`})`, [...(stories.get(high.id)?.trace || []), '--', ...(stories.get(low.id)?.trace || [])]);
        }
        const major = rows.filter(row => row.level === 4);
        const firstThree = rows.filter(row => row.at < 3);
        for (const row of major) {
          const right = row.at < 3 || (major.length > 3 && firstThree.length === 3 && firstThree.every(other => other.level === 4));
          scores[side].major.add(right, section);
          if (!right && side === 'fresh') fail('major', sheet.edition, `${section}: ${titleOf(row.id)} at place ${row.at === Infinity ? 'none' : row.at + 1}`, stories.get(row.id)?.trace);
        }
      }
    }
  }
  return { scores, failures, notes };
}

/** Sampled pairs: each stratum counts for the pairs it stands for. */
function scorePairs(sheet, results, scores, fail, notes) {
  const labelled = {};
  for (const pair of sheet.pairs) if (pair.same !== null && pair.same !== undefined) labelled[pair.stratum] = (labelled[pair.stratum] || 0) + 1;
  for (const pair of sheet.pairs) {
    if (pair.same === null || pair.same === undefined) { notes.unsure += 1; continue; }
    const result = results.get(pair.edition);
    const [a, b] = [pair.a, pair.b].map(id => result?.stories.find(story => story.id === id));
    if (!a || !b) continue;
    const weight = sheet.sizes[pair.stratum] / labelled[pair.stratum];
    const joined = { fresh: a.event === b.event, today: joinedToday(a, b) };
    for (const side of ['fresh', 'today']) {
      if (joined[side]) scores[side].precision.add(pair.same, 'sampled pairs', weight);
      if (pair.same) scores[side].recall.add(joined[side], 'sampled pairs', weight);
    }
    if (joined.fresh !== pair.same) fail(pair.same ? 'recall' : 'precision', pair.edition, `${pair.same ? 'not joined' : 'wrongly joined'}: ${a.title} || ${b.title}`, [...a.trace.slice(0, 3), ...b.trace.slice(0, 3)]);
  }
}

const show = (name, tally) => {
  if (!tally.all) return 'not measured';
  if (name === 'firstFive') return `${(tally.hit / tally.all).toFixed(1)} of 5`;
  return `${(100 * tally.hit / tally.all).toFixed(1)}% (${Math.round(tally.hit)} of ${Math.round(tally.all)})`;
};
const passes = (name, tally) => { const [, target, side] = TARGETS[name]; const value = tally.all ? tally.hit / tally.all : null; return value === null ? null : side === 'min' ? value >= target - 1e-9 : value <= target + 1e-9; };

export function reportText({ scores, failures, notes }, title) {
  const lines = [`# ${title}`, '', `Labelled editions: ${notes.editions.size}. Visible cards without a label: ${notes.unlabelledCards} of ${notes.cards}. Left out as unsure: ${notes.unsure}.`, '', '| Measure | Target | New ranking | Today\'s ranking | Passes |', '|---|---|---|---|---|'];
  for (const [name, [text, target, side]] of Object.entries(TARGETS)) {
    const goal = name === 'firstFive' ? '4 of 5' : `${side === 'min' ? 'at least' : 'at most'} ${Math.round(target * 100)}%`;
    const ok = passes(name, scores.fresh[name]);
    lines.push(`| ${text} | ${goal} | ${show(name, scores.fresh[name])} | ${show(name, scores.today[name])} | ${ok === null ? '-' : ok ? 'yes' : 'NO'} |`);
  }
  lines.push('', '## By section', '', '| Measure | Section | New ranking | Today\'s ranking |', '|---|---|---|---|');
  for (const name of ['place', 'order', 'firstFive', 'major']) for (const section of SECTIONS) {
    const [fresh, today] = ['fresh', 'today'].map(side => scores[side][name].sections[section]);
    if (fresh?.all || today?.all) lines.push(`| ${TARGETS[name][0]} | ${section} | ${show(name, fresh || { all: 0 })} | ${show(name, today || { all: 0 })} |`);
  }
  const count = {};
  for (const { measure } of failures) count[measure] = (count[measure] || 0) + 1;
  lines.push('', `Failures: ${Object.entries(count).map(([name, number]) => `${name} ${number}`).join(', ') || 'none'}.`, '');
  return lines.join('\n');
}
export const usesOf = sheets => new Set(sheets.flatMap(sheet => (sheet.edition ? [sheet.edition] : (sheet.pairs || sheet.rows).map(row => row.edition))).map(id => useOfDay(muscatDay(Number(id) * 1000))));
