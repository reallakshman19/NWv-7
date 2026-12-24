// When each followed topic is searched again. Pure, so the timing is testable.
/** This app's own search service: on the same site when Netlify hosts the app,
 *  or the address given at build time when GitHub Pages does. Empty when there is none.
 *  Each setting is read by name: the build would copy a whole `import.meta.env` into the public files. */
export function topicSearchUrl(sameSite = import.meta.env.VITE_STATIC_FRONTEND, address = import.meta.env.VITE_TOPIC_SEARCH_URL) {
  return sameSite === 'true' ? '/api/public/topic-search' : ownServiceUrl(address);
}

/** The address of a small service of this app's own, or '' when it is not a plain https one. */
export function ownServiceUrl(address) {
  try {
    const url = new URL(String(address || '').trim());
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash ? url.href : '';
  } catch { return ''; }
}

/** Without its own service a search passes through public relays, so it runs only when the reader presses the button. */
export const canSearchPrivately = () => topicSearchUrl() !== '';

export const FOLLOWING_SEARCH_KEY = 'newsapp.following.search.v1';
const MINUTE = 60_000;
export const SEARCH_EVERY = 30 * MINUTE;
export const SEARCH_ON_RETURN = 5 * MINUTE;
export const SEARCH_AT_ONCE = 2;
const MAX_WAIT = 4 * 60 * MINUTE;

export function readSearchState(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(FOLLOWING_SEARCH_KEY) || '{}');
    return { informed: saved?.informed === true, manual: saved?.manual === true,
      topics: saved?.topics && typeof saved.topics === 'object' && !Array.isArray(saved.topics) ? saved.topics : {} };
  } catch { return { informed: false, manual: false, topics: {} }; }
}

export function writeSearchState(storage, state) {
  try { storage?.setItem(FOLLOWING_SEARCH_KEY, JSON.stringify(state)); } catch { /* session only */ }
}

export function recordSearch(state, id, ok, now) {
  return { ...state, topics: { ...state.topics, [id]: { at: now, failures: ok ? 0 : Math.min(8, (state.topics[id]?.failures || 0) + 1) } } };
}

/** Oldest first. After a failure: 5 minutes, then 10, 20 and so on to 4 hours; a paused topic never runs. */
export function dueTopics(state, topics, now, { returning = false, running = 0 } = {}) {
  if (!state.informed || state.manual) return [];
  const wait = row => (row.failures ? Math.min(MAX_WAIT, SEARCH_ON_RETURN * 2 ** (row.failures - 1)) : returning ? SEARCH_ON_RETURN : SEARCH_EVERY);
  return topics.filter(topic => !topic.options?.paused).map(topic => ({ topic, row: state.topics[topic.id] }))
    .filter(({ row }) => !row || !Number.isFinite(row.at) || row.at > now || now - row.at >= wait(row))
    .sort((a, b) => (a.row?.at || 0) - (b.row?.at || 0))
    .slice(0, Math.max(0, SEARCH_AT_ONCE - running)).map(({ topic }) => topic);
}
