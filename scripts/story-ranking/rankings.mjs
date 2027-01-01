// Runs today's Main ranking and the new one on one saved edition.
import { rankMainStories } from '../../src/services/storyRanking/index.js';
import { ADAPTERS, checkPlace } from '../../src/services/storyRanking/adapters.js';
import { describeTrace } from '../../src/services/storyRanking/trace.js';
import { compareStorySimilarity } from '../../src/utils/similarity.js';
import { classifyTopStoryEvent } from '../../src/services/topStories/topStoriesEventClassifier.js';
import { scoreAreaRelevance } from '../../src/services/areaRelevanceScorer.js';
import { newsIdentityKey } from '../../src/services/newsStoryIdentity.js';

export const VISIBLE = { topStories: 10, world: 5, india: 5, chennai: 5, muscat: 5 };
const quiet = () => { const kept = {}; for (const name of ['log', 'info', 'warn', 'error', 'debug']) { kept[name] = console[name]; console[name] = () => {}; } return () => Object.assign(console, kept); };

let clock = 0;
const realNow = Date.now.bind(Date);
const store = new Map();
let body = '';

/** The app loads the edition as it would in a browser, at the moment it was published, with default settings. */
async function runToday(edition) {
  const restore = quiet();
  const { fetch: realFetch, localStorage: realStorage } = globalThis;
  try {
    clock = edition.now - realNow();
    Date.now = () => realNow() + clock;
    body = edition.body;
    store.clear();
    globalThis.fetch = async input => (String(input?.url || input).includes('sections_latest.json') ? new Response(body, { status: 200 }) : new Response('', { status: 404 }));
    globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key) };
    const [dataset, location] = await Promise.all([import('../../src/data/datasets/sectionsDataset.js'), import('../../src/services/storyLocationPriority.js')]);
    const { data } = await dataset.load({ forceRefresh: true });
    if (data.rankingError) throw new Error(data.rankingError);
    const lists = location.applyMainAreaRelevance({ ...data.sections });
    return { topStories: data.frontPage || [], world: lists.world || [], india: lists.india || [], chennai: lists.chennai || [], trichy: lists.trichy || [], muscat: lists.local || [] };
  } finally {
    Date.now = realNow;
    globalThis.fetch = realFetch;
    if (realStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = realStorage;
    restore();
  }
}

/** What the old classifier's kinds can stand for in the labels. */
const OLD_KINDS = { war_conflict: ['conflict'], public_safety: ['accident', 'crime', 'conflict'], disaster: ['disaster'], governance: ['politics', 'election', 'diplomacy', 'policy'], court_legal: ['court'], economy_systemic: ['economy'], civic_alert: ['service', 'weather', 'policy'], local_alert: ['service', 'weather'], routine_business: ['economy'], sports: ['sport'], entertainment_promo: ['culture'], unknown: ['other'] };

export async function rankEdition(edition) {
  const started = performance.now();
  const result = rankMainStories(edition.sections, { now: edition.now });
  const ms = Math.round(performance.now() - started);
  const old = await runToday(edition);
  const groupOf = new Map(result.groups.flatMap(group => group.members.map(member => [member.id, group])));
  const stories = result.readings.map(reading => {
    const check = id => result.dropped[id].find(row => row.id === reading.id);
    return {
      id: reading.id, feeds: reading.feeds, source: reading.story.sourceGroup || reading.story.source, at: reading.story.publishedAt, title: reading.text.title, summary: reading.text.summary.slice(0, 300),
      family: reading.event.family.id, kind: reading.event.family.kind, level: reading.importance.level, day: reading.when.date, place: reading.where.place?.name || '', from: reading.where.from, event: groupOf.get(reading.id).id,
      places: Object.fromEntries(['chennai', 'trichy', 'muscat'].map(id => [id, checkPlace(ADAPTERS[id], reading.where)])),
      old: { kinds: OLD_KINDS[classifyTopStoryEvent(reading.story).eventType] || ['other'], chennai: !['weak', 'off-area', 'country', 'backfill'].includes(scoreAreaRelevance(reading.story, 'chennai').label), muscat: !['weak', 'off-area', 'backfill'].includes(scoreAreaRelevance(reading.story, 'muscat').label) },
      dropped: Object.fromEntries(Object.keys(ADAPTERS).filter(check).map(id => [id, check(id).reason])),
      trace: describeTrace([...reading.trace, ...reading.importance.trace]),
    };
  });
  const row = item => ({ id: item.id, score: item.score, level: item.level, event: item.event, trace: describeTrace(item.trace) });
  return {
    edition: edition.id, now: edition.now, ms, stories,
    links: result.groups.flatMap(group => group.links.map(link => ({ ...link, event: group.id }))),
    fresh: { ranked: Object.fromEntries(Object.entries(result.ranked).map(([id, { rows }]) => [id, rows.map(row)])), shown: Object.fromEntries(Object.entries(result.shown).map(([id, rows]) => [id, rows.map(item => item.id)])) },
    today: {
      ranked: Object.fromEntries(Object.entries(old).map(([id, rows]) => [id, rows.map(item => newsIdentityKey(item))])),
      shown: Object.fromEntries(Object.entries(VISIBLE).map(([id, count]) => [id, old[id].slice(0, count).map(item => newsIdentityKey(item))])),
      titles: Object.fromEntries(Object.entries(VISIBLE).flatMap(([id, count]) => old[id].slice(0, count).map(item => [newsIdentityKey(item), item.title]))),
    },
  };
}

/** Would today's Main treat these two stories as one? */
export const joinedToday = (a, b) => Boolean(compareStorySimilarity({ title: a.title, summary: a.summary, source: a.source, url: a.id, publishedAt: a.at }, { title: b.title, summary: b.summary, source: b.source, url: b.id, publishedAt: b.at })?.isDuplicate);
