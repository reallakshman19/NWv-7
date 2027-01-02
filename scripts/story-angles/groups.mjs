// Groups of reports of one event, taken from saved editions, as the input for judging and measuring angles.
import { rankMainStories } from '../../src/services/storyRanking/index.js';
import { chooseEditions, readEdition } from '../story-ranking/editions.mjs';

const KEEP = ['title', 'summary', 'source', 'sourceGroup', 'url', 'publishedAt', 'author', 'sourceOrigin', 'sourceDistributionType'];
const pick = story => Object.fromEntries(KEEP.filter(name => story[name]).map(name => [name, name === 'summary' ? String(story[name]).slice(0, 600) : story[name]]));
const sameTitle = (a, b) => a.title.toLowerCase().replace(/\W+/g, ' ') === b.title.toLowerCase().replace(/\W+/g, ' ');

/** Every event of two or more different reports that a card of Main shows, each event once over all the days. */
export function collectGroups(dir, options) {
  const seen = new Set();
  const out = [];
  for (const { id, file, day, use } of chooseEditions(dir, { 'per-day': 1, ...options })) {
    const edition = readEdition(file);
    const result = rankMainStories(edition.sections, { now: edition.now });
    const shown = new Map(Object.entries(result.shown).flatMap(([section, rows]) => rows.map(row => [row.event, section])));
    for (const group of result.groups) {
      const rows = group.members.map(member => member.story);
      if (!shown.has(group.id) || !rows.some(row => !sameTitle(row, rows[0])) || group.members.some(member => seen.has(member.id))) continue;
      group.members.forEach(member => seen.add(member.id));
      const at = new Map(group.members.map((member, index) => [member.id, index]));
      const lead = at.get(result.shown[shown.get(group.id)].find(row => row.event === group.id).id);
      out.push({ key: `${id}:${group.id}`, day, use, section: shown.get(group.id), lead, reports: rows.map(pick), links: group.links.map(link => ({ from: at.get(link.from), to: at.get(link.to), rule: link.rule, detail: link.detail })) });
    }
  }
  return out;
}
