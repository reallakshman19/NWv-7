// Reads the edition that Main already holds, ranks it with the new ranking, and returns rows that Main's cards can show.
import { getSectionsSnapshotRuntimeSummary, loadSectionsSnapshot, normalizePrefetchedSectionItem } from '../../adapters/sectionsSnapshotFetcher.js';
import { captureNewsEvidenceRows } from '../newsClusterEvidence.js';
import { newsIdentityKey } from '../newsStoryIdentity.js';
import { filterEligibleSectionItems } from '../rssAggregator.js';
import { relatedViews } from '../storyAngles/related.js';
import { FEEDS, SECTIONS, arrangeMain } from './arrange.js';

const PAGE_NAMES = { tn: 'chennai', muscat: 'local' };
const TOP_LIMIT = 25;
const TIMEOUT_MS = 30_000;

/** As many rows as today's lists hold, see getSectionLimit in sectionsDataset.js. World has no switch on Main. */
export function listLimits(settings = {}) {
  const count = name => { const own = settings.sections?.[name]?.count; return Math.min(30, Number.isInteger(own) && own > 0 ? own + 5 : 10); };
  return Object.fromEntries(Object.keys(SECTIONS).map(name => [name, name === 'topStories' ? TOP_LIMIT : name !== 'world' && !settings.sections?.[name]?.enabled ? 0 : count(name)]));
}

/** The published feeds without what the reader has blocked. The ranking itself checks place and age. */
export function readableFeeds(snapshot, settings, now) {
  return Object.fromEntries(FEEDS.map(feed => {
    const publication = getSectionsSnapshotRuntimeSummary(snapshot, feed);
    const rows = (Array.isArray(snapshot.sections?.[feed]) ? snapshot.sections[feed] : [])
      .map(row => normalizePrefetchedSectionItem(row, PAGE_NAMES[feed] || feed, feed, publication.fetchedAt, publication.stale));
    // No section name: the old rules on what belongs to India or Tamil Nadu are not part of the new ranking.
    return [feed, filterEligibleSectionItems(rows, '', settings, settings.newsSources, now)];
  }));
}

function rowsById(feeds) {
  const byId = new Map();
  for (const row of Object.values(feeds).flat()) { const id = newsIdentityKey(row); if (!byId.has(id)) byId.set(id, row); }
  return byId;
}
const linksOf = (links, byId) => links.map(({ from, to, rule, detail }) => ({ from: byId.get(from)?.url, to: byId.get(to)?.url, rule, detail }));

/** For the critique: a story of either ranking, with the other reports of its event and what ties them together. */
export function storyFinder(events, feeds) {
  const byId = rowsById(feeds);
  const byReport = new Map(events.flatMap(event => event.members.map(id => [id, event])));
  return story => {
    const event = byReport.get(newsIdentityKey(story));
    return event ? { ...story, newsEvidenceRows: event.members.map(id => byId.get(id)).filter(Boolean), eventLinks: linksOf(event.links, byId) } : { ...story, newsEvidenceRows: [] };
  };
}

/** For the critique: positions in other stories of the edition on the same wider matter. The edition is read when the first popup asks. */
export function relatedFinder(feeds) {
  let find = null;
  return (story, known) => (find ??= relatedViews([...rowsById(feeds).values()]))(story, { without: story.newsEvidenceRows, known });
}

/** The cards of one edition, from the worker's answer. */
export function toCards({ lists }, feeds) {
  const byId = rowsById(feeds);
  return Object.fromEntries(Object.entries(lists).map(([name, rows]) => [name, rows.map(({ id, members, links, score, level, publishers, why }) => ({
    ...byId.get(id),
    sourceCount: publishers,
    newsEvidenceRows: captureNewsEvidenceRows(members.map(member => byId.get(member)).filter(Boolean)),
    eventLinks: linksOf(links, byId),
    _topStoryRank: { normalizedScore: Math.min(1, Math.max(0, score / 100)) },
    _newRanking: { score, level, why },
  }))]));
}

function arrange(job, signal) {
  if (typeof Worker !== 'function') return Promise.resolve(arrangeMain(job));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./arrange.worker.js', import.meta.url), { type: 'module' });
    const end = (settle, value) => { clearTimeout(timer); signal?.removeEventListener('abort', stop); worker.terminate(); settle(value); };
    const stop = () => end(reject, signal.reason);
    const timer = setTimeout(() => end(reject, new Error('New ranking took too long')), TIMEOUT_MS);
    signal?.addEventListener('abort', stop, { once: true });
    worker.onmessage = ({ data }) => (data.lists ? end(resolve, data) : end(reject, new Error(data.error)));
    worker.onerror = event => end(reject, new Error(event.message || 'New ranking failed'));
    worker.postMessage(job);
  });
}

/** `lists`: the cards per section. `withReports(story)`: that story with the other reports of its event. `related(story, views)`: views from related stories, beside the event's own. */
export async function loadNewMainLists({ settings = {}, signal, now = Date.now() } = {}) {
  const snapshot = await loadSectionsSnapshot(signal ? { signal } : {});
  signal?.throwIfAborted();
  const feeds = readableFeeds(snapshot, settings, now);
  const answer = await arrange({ sections: feeds, limits: listLimits(settings), now }, signal);
  const lists = toCards(answer, feeds);
  // Nothing recent enough for Top Stories: today's ranking knows how to show an old edition, this one does not.
  if (!lists.topStories?.length) throw new Error('No current stories for the new ranking');
  return { lists, withReports: storyFinder(answer.events, feeds), related: relatedFinder(feeds) };
}
