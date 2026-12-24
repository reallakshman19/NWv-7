// Searches Google News for the topics on the owner's list and saves what it
// finds. The list and the results live in a separate public repository, which
// must hold no trace of this one: commits there carry only its own name, and a
// report that happens to name this project is left out.
import { fileURLToPath } from 'node:url';
import { parseSearchFeed } from '../netlify/functions/topic-search.mjs';
import { mergeArchive, searchedReports } from '../src/services/followingArchive.js';
import { FOLLOWING_STARTERS } from '../src/services/followingDesk.js';
import { LIST_PATH, RESULTS_PATH, readList, readResults, topicListText } from '../src/services/topicStore.js';
import { buildTopicQuery, editionCountry } from '../src/utils/topicQueryBuilder.js';
import { inspectPublicText } from './public_release_identity.mjs';
import { openStore, reportFailure, storeUrl } from './public_store.mjs';

const SEARCH_AGAIN = 25 * 60_000;
const ATTEMPTS = 3;

/** Today is searched apart from the week: one search returns at most 100 reports, so a week's search misses most of a busy day. */
async function searchTopic({ words, country, lang }, { fetcher, clock, pause }) {
  const found = [];
  for (const timeRange of ['1d', '7d']) {
    const response = await fetcher(buildTopicQuery(words, { country: editionCountry(country, lang), lang, timeRange }), {
      redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { Accept: 'application/rss+xml' },
    });
    const items = response.ok ? parseSearchFeed(await response.text(), clock()) : null;
    if (!items) throw new Error('No answer');
    found.push(...items);
    await new Promise(done => setTimeout(done, pause));
  }
  const topic = { id: 'found', query: words, options: { timeRange: '7d' } };
  const rows = mergeArchive({}, [topic], { found: searchedReports(found, clock()) }, clock()).found?.rows || [];
  return rows.map(({ title, url, source, publishedAt }) => ({ title, url, source, publishedAt }))
    .filter(row => !inspectPublicText(JSON.stringify(row)).identity);
}

function parse(text) {
  try { return JSON.parse(text); } catch { return null; }
}

export async function runTopicSearch({ url, key = '', fetcher = fetch, clock = Date.now, pause = 2_000 }) {
  const store = openStore(url, key);
  const fresh = new Map();
  const failed = new Set();
  try {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
      store.update();
      const saved = store.read(LIST_PATH);
      const list = saved ?? topicListText(FOLLOWING_STARTERS);
      const searches = readList(list);
      const known = new Map(readResults(parse(store.read(RESULTS_PATH))).map(row => [row.line, row]));
      for (const search of searches) {
        const { line } = search;
        if (fresh.has(line) || failed.has(line) || clock() - (known.get(line)?.checkedAt || 0) < SEARCH_AGAIN) continue;
        // One refused search must not cost the others; its earlier results stay.
        try { fresh.set(line, { line, reports: await searchTopic(search, { fetcher, clock, pause }), checkedAt: clock() }); } catch { failed.add(line); }
      }
      const topics = searches.map(({ line }) => fresh.get(line) || known.get(line)).filter(Boolean);
      const summary = { listed: searches.length, searched: fresh.size, failed: failed.size, saved: true };
      if (saved !== null && !fresh.size && topics.length === known.size) return { ...summary, saved: false };
      const results = { updatedAt: clock(), topics: topics.map(({ line, checkedAt, reports }) => ({ search: line, checkedAt, reports })) };
      if (store.save({ ...(saved === null ? { [LIST_PATH]: list } : {}), [RESULTS_PATH]: `${JSON.stringify(results, null, 1)}\n` })) return summary;
    }
    throw new Error('The storage repository kept changing.');
  } finally { store.close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const key = process.env.TOPIC_STORE_TOKEN;
  if (!key) console.log('::notice::TOPIC_STORE_TOKEN is not set, so there is nowhere to save results. See docs/operations/TOPIC_SEARCH_GITHUB.md.');
  else {
    try {
      const { listed, searched, failed, saved } = await runTopicSearch({ url: storeUrl, key });
      console.log(`${listed} topics listed, ${searched} searched, ${failed} not answered. ${saved ? 'Saved.' : 'Nothing new to save.'}`);
      if (failed && !searched) console.log('::warning::Google News answered no search this time. Earlier results are kept.');
    } catch (error) { reportFailure('Topic results could not be saved', error); }
  }
}
