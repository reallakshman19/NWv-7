// Each event once on Main: who keeps a story that fits several sections.
import settings from './settings/repeats.json' with { type: 'json' };
import { trace } from './trace.js';

const FILE = { file: 'repeats.json', version: settings.version };

/**
 * `ranked`: { topStories: { show, rows }, chennai: … }, each row with `event` (the group's id) and `level`.
 * Returns the visible rows of each section, and for every hidden row the section that keeps its event.
 */
export function removeRepeats(ranked) {
  const keeper = new Map();
  const shown = Object.fromEntries(Object.keys(ranked).map(section => [section, []]));
  const hidden = [];
  const take = (section, allowed) => {
    const { rows, show } = ranked[section];
    for (const row of rows) {
      if (shown[section].length >= show) break;
      if (shown[section].includes(row)) continue;
      if (keeper.has(row.event)) { if (keeper.get(row.event) !== section) hidden.push({ section, row, trace: trace('repeats', FILE, `kept by ${keeper.get(row.event)}`, '') }); continue; }
      if (!allowed(row)) continue;
      keeper.set(row.event, section);
      shown[section].push({ ...row, trace: [...row.trace, trace('repeats', FILE, `shown in ${section}`, '')] });
    }
  };
  if (ranked.topStories) take('topStories', row => row.level >= settings.topStoriesKeepsFrom);
  for (const section of settings.order) if (ranked[section]) take(section, () => true);
  if (ranked.topStories) {
    take('topStories', () => true);
    shown.topStories.sort((a, b) => b.score - a.score);
  }
  return { shown, hidden };
}

export const REPEATS_SETTINGS = FILE;
