// Positions in reports of other stories on the same wider matter: the war behind one strike, the dispute behind one
// statement. They may not be about the card's own event, so the page shows them under a heading of their own.
import { newsUrl } from '../newsStoryIdentity.js';
import settings from './settings/angles.json' with { type: 'json' };
import { isTitleCase, readPassages, wordsOf } from './passages.js';
import { sameSpeaker, stanceLabel, viewsIn } from './views.js';

const rules = settings.related;
const HOUR = 3_600_000;
const COMMON = new Set([...settings.common.split(' '), ...rules.common.split(' ')]);
const SAME = new Map(Object.entries(rules.same).flatMap(([word, others]) => [word, ...others.split(' ')].map(other => [other, word])));
const ACTORS = new Set(rules.actors.split(' '));
const PLACES = new Set(rules.places.split(' ').filter(place => !ACTORS.has(place)));
const NOT_A_WAR = new RegExp(rules.notAWar, 'gi');

const bare = word => word.toLowerCase().replace(/^u\.s\.?$/, 'us');
const stem = word => SAME.get(bare(word)) || bare(word).replace(/(?:ies|es|s|ed|ing)$/, '').slice(0, 9);
const partsOf = text => wordsOf(text).flatMap(word => word.split('-'));
// "US" is a country, "us" is not.
const keywords = text => new Set(partsOf(text.replace(NOT_A_WAR, ' ')).filter(word => word.length > 1 && !/^\d/.test(word) && (/^(?:US|U\.S)/.test(word) || !COMMON.has(word.toLowerCase()))).map(stem));
/** "Sonam Wangchuk" is one thing to share, not two: words side by side in the text count once. */
function things(shared, text) {
  const order = partsOf(text).map(stem);
  const inside = word => shared.includes(word);
  const joined = new Set(order.filter((word, at) => at && inside(word) && inside(order[at - 1]) && word !== order[at - 1]));
  return shared.filter(word => !joined.has(word) && !ACTORS.has(word)).length;
}
const placesIn = words => [...words].filter(word => PLACES.has(word));

/**
 * relatedViews(reports) reads an edition once and returns
 * (story, { without, known }) => the positions found in other stories, the nearest first, in the form that the critique shows.
 * `without`: the reports of the story's own event. `known`: the views already shown for it.
 */
export function relatedViews(reports) {
  const rows = reports.map(report => ({ report, url: newsUrl(report), ...readPassages(report) })).filter(row => row.title && row.url);
  const [lower, upper, small] = [new Set(), new Set(), new Set()];
  for (const { passages } of rows) for (const { text } of passages) if (!isTitleCase(text)) partsOf(text).forEach((word, at) => {
    if (/^\p{Ll}/u.test(word)) { lower.add(word.toLowerCase()); small.add(stem(word)); } else if (at && /^\p{Lu}/u.test(word)) upper.add(stem(word));
  });
  const isName = word => upper.has(word) && !small.has(word) && !ACTORS.has(word);
  const seen = new Map();
  for (const row of rows) { row.head = keywords(row.title); row.all = keywords(`${row.title}. ${row.summary}`); for (const word of row.all) seen.set(word, (seen.get(word) || 0) + 1); }
  // A word that many stories of the day use ties two of them less.
  const weigh = word => Math.log((rows.length + 2) / ((seen.get(word) || 0) + 0.5));
  const size = words => Math.sqrt([...words].reduce((sum, word) => sum + weigh(word) ** 2, 0)) || 1;
  const alike = (a, b) => [...a].reduce((sum, word) => sum + (b.has(word) ? weigh(word) ** 2 : 0), 0) / (size(a) * size(b));
  const speaking = rows.map(row => ({ ...row, views: row.passages.flatMap(({ text }) => viewsIn(text, lower)) })).filter(({ views }) => views.length);

  /** What ties a view to the story, or null. */
  function tie(view, row, { head, all, where }) {
    // "Did the party oppose the Bill?" is a question, not a position.
    if (/\?["']?$/.test(view.text)) return null;
    const said = keywords(view.text);
    const words = new Set([...said, ...row.head]);
    const shared = [...words].filter(word => all.has(word));
    const speaker = keywords(view.speaker);
    if (!shared.some(word => head.has(word)) || !shared.some(word => said.has(word)) || shared.every(word => speaker.has(word))) return null;
    const there = placesIn(words);
    const samePlace = there.some(place => where.includes(place));
    if (there.length && where.length && !samePlace) return null;
    const score = Math.max(alike(head, row.head), alike(all, row.all));
    const sameWar = head.has('war') && shared.includes('war') && there.some(place => head.has(place));
    if (!sameWar && (score < rules.alike || things(shared, `${view.text} . ${row.title}`) < rules.words || shared.reduce((sum, word) => sum + weigh(word), 0) < rules.weight || !shared.some(isName))) return null;
    // The card's own words again tell nothing new.
    return alike(head, said) >= rules.repeats ? null : { score, shared };
  }

  return (story, { without = [], known = [] } = {}) => {
    const { title, summary } = readPassages(story);
    const [head, all] = [keywords(title), keywords(`${title}. ${summary}`)];
    const mine = { head, all, where: placesIn(placesIn(head).length ? head : all) };
    const skip = new Set([newsUrl(story), ...without.map(newsUrl)]);
    const near = speaking.filter(({ url, report }) => !skip.has(url) && Math.abs(Number(report.publishedAt) - Number(story.publishedAt)) <= rules.hours * HOUR);
    const found = near.flatMap(row => row.views.map(view => ({ ...view, row, ...tie(view, row, mine) }))).filter(({ score, speaker }) => score !== undefined && /^\p{Lu}/u.test(speaker)).sort((a, b) => b.score - a.score);
    const shown = [];
    for (const view of found) if (shown.length < rules.most && ![...known, ...shown].some(other => sameSpeaker(other.speaker, view.speaker))) shown.push(view);
    return shown.map(({ speaker, stance, text, row, score, shared }) => ({
      speaker, type: stanceLabel(stance), context: title, excerpt: text, url: row.report.url || row.report.link || '', title: row.title, source: row.report.source || row.report.publisher || '', key: `${speaker.toLowerCase()} ${stance} related`, tie: { alike: Math.round(score * 100) / 100, shared },
    }));
  };
}
