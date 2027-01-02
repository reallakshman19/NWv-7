// Sheets for judging stories without seeing what either ranking decided, and the labels that come back.
import fs from 'node:fs';
import path from 'node:path';

export const LIST_FEEDS = ['topStories', 'world', 'india', 'tn', 'trichy', 'muscat'];
const LETTER = { topStories: 'T', world: 'W', india: 'I', tn: 'C', trichy: 'Y', muscat: 'M', business: 'B', technology: 'G' };
export const KINDS = ['disaster', 'accident', 'conflict', 'crime', 'court', 'politics', 'election', 'diplomacy', 'policy', 'service', 'weather', 'health', 'economy', 'education', 'science', 'sport', 'culture', 'community', 'opinion', 'price_list', 'other'];

/** Same seed, same sample. */
export function randomFrom(seed) {
  let state = [...String(seed)].reduce((sum, letter) => (Math.imul(sum, 31) + letter.charCodeAt(0)) | 0, 7);
  return () => { state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = (list, random) => { const out = [...list]; for (let at = out.length - 1; at > 0; at -= 1) { const other = Math.floor(random() * (at + 1)); [out[at], out[other]] = [out[other], out[at]]; } return out; };

const brief = (story, length) => `${story.title}${story.summary ? ` | ${story.summary.slice(0, length)}` : ''}`;
const copies = (a, b) => a.title.toLowerCase().replace(/\W+/g, ' ').trim() === b.title.toLowerCase().replace(/\W+/g, ' ').trim();

/** Every story of the Main feeds of one edition, plus any other card that either ranking shows. */
export function listSheet(result, { length = 130 } = {}) {
  const visible = new Set([...Object.values(result.fresh.shown).flat(), ...Object.values(result.today.shown).flat()]);
  const stories = result.stories.filter(story => story.feeds.some(feed => LIST_FEEDS.includes(feed)) || visible.has(story.id));
  return {
    key: { type: 'lists', edition: result.edition, ids: stories.map(story => story.id) },
    text: stories.map((story, at) => `${at} ${story.feeds.map(feed => LETTER[feed] || '').join('')} ${Math.round((result.now - story.at) / 3_600_000)}h | ${brief(story, length)}`).join('\n'),
  };
}

/** Pairs from many editions: some joined, some alike but not joined, mixed and unmarked. */
export function pairSheet(results, { count = 120, seed = 1, length = 110 } = {}) {
  const random = randomFrom(seed);
  const strata = { joined: [], alike: [], related: [] };
  for (const result of results) {
    const stories = result.stories.filter(story => story.feeds.some(feed => LIST_FEEDS.includes(feed)));
    const words = stories.map(story => new Set(brief(story, 200).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []));
    const seen = new Map();
    for (const set of words) for (const word of set) seen.set(word, (seen.get(word) || 0) + 1);
    const rare = words.map(set => new Set([...set].filter(word => seen.get(word) <= 6 && seen.get(word) > 1)));
    for (let i = 0; i < stories.length; i += 1) for (let j = i + 1; j < stories.length; j += 1) {
      if (copies(stories[i], stories[j])) continue;
      const pair = { edition: result.edition, a: stories[i].id, b: stories[j].id, text: [brief(stories[i], length), brief(stories[j], length)] };
      const shared = [...rare[i]].filter(word => rare[j].has(word)).length;
      if (stories[i].event === stories[j].event) strata.joined.push(pair);
      else if (shared >= 3) strata.alike.push(pair);
      else if (shared === 2) strata.related.push(pair);
    }
  }
  const share = { joined: 0.45, alike: 0.4, related: 0.15 };
  const rows = shuffle(Object.entries(strata).flatMap(([stratum, pairs]) => shuffle(pairs, random).slice(0, Math.round(count * share[stratum])).map(pair => ({ ...pair, stratum }))), random);
  return {
    key: { type: 'pairs', sizes: Object.fromEntries(Object.entries(strata).map(([name, pairs]) => [name, pairs.length])), pairs: rows.map(({ edition, a, b, stratum }) => ({ edition, a, b, stratum })) },
    text: rows.map((row, at) => `${at}\n  A ${row.text[0]}\n  B ${row.text[1]}`).join('\n'),
  };
}

const DATE_WORDS = /\b(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day|yesterday|tomorrow|(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})\b/i;
/** Stories whose text holds a date wording, with the day they were published. */
export function dateSheet(results, { count = 60, seed = 1 } = {}) {
  const seen = new Set();
  const all = results.flatMap(result => result.stories.filter(story => DATE_WORDS.test(`${story.title} ${story.summary}`) && !seen.has(story.title) && seen.add(story.title)).map(story => ({ edition: result.edition, story })));
  const rows = shuffle(all, randomFrom(seed)).slice(0, count);
  return {
    key: { type: 'dates', rows: rows.map(({ edition, story }) => ({ edition, id: story.id })) },
    text: rows.map(({ story }, at) => `${at} published ${new Date(story.at + (story.feeds.includes('muscat') ? 4 : 5.5) * 3_600_000).toUTCString().slice(0, 22)} | ${brief(story, 240)}`).join('\n'),
  };
}

export function writeSheet(dir, name, { key, text }) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.key.json`), `${JSON.stringify(key)}\n`);
  fs.writeFileSync(path.join(dir, `${name}.sheet.txt`), `${text}\n`);
}

/**
 * Labels as text, one line per story, number first.
 * lists:  "12 crime 2 c"        kind (or a/b when both fit), importance 0 to 4 or ?, where: c t s m o i w (several allowed) or ?
 *         "same 3 7 9"          these report one event;   "maybe 4 8"  not sure
 * pairs:  "5 yes" | "5 no" | "5 ?"
 * dates:  "5 2026-11-09" | "5 none" | "5 ?"
 */
export function readLabels(dir) {
  return fs.readdirSync(dir).filter(name => name.endsWith('.labels.txt')).sort().map(name => {
    const key = JSON.parse(fs.readFileSync(path.join(dir, name.replace('.labels.txt', '.key.json')), 'utf8'));
    const lines = fs.readFileSync(path.join(dir, name), 'utf8').split('\n').map(line => line.replace(/#.*/, '').trim()).filter(Boolean);
    const problem = line => { throw new Error(`${name}: cannot read "${line}"`); };
    const out = { name: name.replace('.labels.txt', ''), ...key };
    if (key.type === 'lists') {
      out.stories = new Map();
      out.same = [];
      out.maybe = [];
      for (const line of lines) {
        const [first, ...rest] = line.split(/\s+/);
        if (first === 'same' || first === 'maybe') { const ids = rest.map(number => key.ids[Number(number)] ?? problem(line)); out[first].push(ids); continue; }
        const [kind, level, where] = rest;
        const kinds = kind?.split('/') || [];
        if (!key.ids[Number(first)] || !kinds.every(value => KINDS.includes(value)) || !/^[0-4?]$/.test(level || '') || !/^(?:[ctsmoiw]+|\?)$/.test(where || '')) problem(line);
        out.stories.set(key.ids[Number(first)], { kinds, level: level === '?' ? null : Number(level), where: where === '?' ? null : where });
      }
    } else if (key.type === 'pairs') {
      out.pairs = key.pairs.map(pair => ({ ...pair, same: null }));
      for (const line of lines) { const [, at, value] = /^(\d+) (yes|no|\?)$/.exec(line) || problem(line); out.pairs[Number(at)].same = value === 'yes' ? true : value === 'no' ? false : undefined; }
    } else {
      out.rows = key.rows.map(row => ({ ...row, day: null }));
      for (const line of lines) { const [, at, value] = /^(\d+) (\d{4}-\d\d-\d\d|none|\?)$/.exec(line) || problem(line); out.rows[Number(at)].day = value; }
    }
    return out;
  });
}
