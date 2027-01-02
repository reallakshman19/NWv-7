// The new story ranking as lists for the Main page. Runs in the worker; knows nothing about the page.
import { rankMainStories } from '../storyRanking/index.js';
import { ADAPTERS } from '../storyRanking/adapters.js';
import { removeRepeats } from '../storyRanking/repeats.js';
import { describeTrace } from '../storyRanking/trace.js';

/** Main's name for a section -> the ranking's name. */
export const SECTIONS = { topStories: 'topStories', world: 'world', india: 'india', chennai: 'chennai', local: 'muscat' };

/**
 * `sections`: the published feeds. `limits`: { world: 10, … }, how many rows a section may hold, 0 when it is not on the page.
 * Returns `lists`: per section [{ id, members, links, score, level, publishers, why }], first what the ranking shows, then what follows behind "Show more";
 * and `events`: [{ members, links }], every event that more than one report tells, for the critique of any story on Main.
 */
export function arrangeMain({ sections, limits, now }) {
  const { ranked, groups } = rankMainStories(sections, { now });
  const byEvent = new Map(groups.map(group => [group.id, { members: group.members.map(member => member.id), links: group.links }]));
  const names = Object.keys(SECTIONS).filter(name => limits[name] > 0);
  // An event must not be kept by a section that the reader has switched off.
  const { shown } = removeRepeats(Object.fromEntries(names.map(name => [SECTIONS[name], ranked[SECTIONS[name]]])));
  const used = new Set(Object.values(shown).flat().map(row => row.event));
  const lists = {};
  for (const name of names) {
    const first = shown[SECTIONS[name]];
    const rows = first.slice(0, limits[name]);
    for (const row of ranked[SECTIONS[name]].rows) {
      if (rows.length >= limits[name]) break;
      if (used.has(row.event)) continue;
      used.add(row.event);
      rows.push(row);
    }
    lists[name] = rows.map(row => ({ id: row.id, ...byEvent.get(row.event), score: row.score, level: row.level, publishers: row.publishers, why: describeTrace(row.trace) }));
  }
  return { lists, events: [...byEvent.values()].filter(({ members }) => members.length > 1) };
}

export const FEEDS = [...new Set(Object.values(ADAPTERS).flatMap(adapter => adapter.feeds))];
