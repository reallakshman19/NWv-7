// What a passage is about: the settings' own wordings first, then the editorial frames that Insight already uses.
import editorial from '../../../config/insight_editorial_angles.json' with { type: 'json' };
import settings from './settings/angles.json' with { type: 'json' };
import { firstWording } from './text.js';

const frames = editorial.frames.filter(frame => settings.frames[frame.id]).map(frame => ({ id: frame.id, aspect: settings.frames[frame.id], action: new RegExp(frame.action, 'iu'), context: new RegExp(frame.context, 'iu'), exclude: frame.exclude ? new RegExp(frame.exclude, 'iu') : null }));
const byId = new Map(settings.aspects.map(aspect => [aspect.id, aspect]));
export const ASPECT_IDS = settings.aspects.map(aspect => aspect.id);
export const aspectLabel = id => byId.get(id)?.label || id;

const PASSING = new RegExp(settings.passing.after, 'i');
const PASSING_FIRST = new RegExp(settings.passing.first, 'i');

/** Every aspect of one passage: [{ aspect, rule, text }]. Of a headline, only its news counts, not the occasion after it. */
export function aspectsOf(passage, where = '') {
  let news = passage;
  if (where === 'headline') {
    news = passage.replace(PASSING_FIRST, '');
    const occasion = news.search(PASSING);
    if (occasion > 15) news = news.slice(0, occasion);
  }
  const found = [];
  for (const { id, words, not } of settings.aspects) {
    const text = settings.passing.readAll.includes(id) ? passage : news;
    const hit = !firstWording(not, text) && firstWording(words, text);
    if (hit) found.push({ aspect: id, rule: 'wording', text: hit.text });
  }
  if (found.length) return found;
  for (const frame of frames) {
    const action = frame.action.exec(news);
    const context = frame.context.exec(news);
    // Action and subject must stand near each other: words far apart are no statement.
    if (action && context && !frame.exclude?.test(passage) && !firstWording(byId.get(frame.aspect)?.not, news) && Math.abs(action.index - context.index) <= settings.frameReach) return [{ aspect: frame.aspect, rule: `editorial frame ${frame.id}`, text: action[0].trim() }];
  }
  return [];
}
