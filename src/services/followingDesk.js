const DAY = 86_400_000;
export const MAX_FOLLOWING_ARTICLES = 32;
export const MAX_FOLLOWING_CACHE_TOPICS = 24;
export const FOLLOWING_CACHE_KEY = 'nw7.following.retained.v1';

export const FOLLOWING_STARTERS = Object.freeze([
  { name: 'Tamil Nadu', query: 'Tamil Nadu OR தமிழ்நாடு', icon: '📍', options: { country: 'IN', lang: 'en', timeRange: '7d' } },
  { name: 'Muscat', query: 'Muscat OR مسقط', icon: '📍', options: { country: 'OM', lang: 'en', timeRange: '7d' } },
  { name: 'Cricket', query: 'Cricket OR கிரிக்கெட்', icon: '🏏', options: { country: 'IN', lang: 'en', timeRange: '7d' } },
  { name: 'Technology', query: 'Technology', icon: '💻', options: { country: 'IN', lang: 'en', timeRange: '7d' } },
]);

const STOP_WORDS = new Set(['a', 'an', 'the', 'at', 'of', 'and', 'in', 'to', 'for', 'on']);

export function followingText(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().replace(/ +/g, ' ');
}

export function followingWindowMs(value) {
  const match = /^(\d{1,3})(h|d)$/i.exec(String(value || '').trim());
  if (!match || Number(match[1]) === 0) return 30 * DAY;
  return Math.min(30 * DAY, Number(match[1]) * (match[2].toLowerCase() === 'h' ? DAY / 24 : DAY));
}

export function followingWindowLabel(value) {
  const hours = followingWindowMs(value) / (DAY / 24);
  return hours >= 24 && hours % 24 === 0 ? `${hours / 24} ${hours === 24 ? 'day' : 'days'}`
    : `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

export function topicSignature(topic) {
  return JSON.stringify([
    String(topic?.query || topic?.name || '').trim().normalize('NFKC').toLowerCase(),
    String(topic?.options?.country || '').toUpperCase(),
    String(topic?.options?.lang || '').toLowerCase(),
    followingWindowMs(topic?.options?.timeRange),
    (Array.isArray(topic?.options?.excludeTerms) ? topic.options.excludeTerms : []).map(followingText).filter(Boolean).sort()
  ]);
}

// A small exact alias lexicon for common publication names/terms. Do not
// use substring matching: e.g. "Iran" must not match "Iranology".
const ARTICLE_QUERY_ALIASES = [
  ['iran', 'iranian', 'ஈரான்'],
  ['rajini', 'rajinikanth', 'ரஜினி', 'ரஜினிகாந்த்'],
  ['delimitation', 'தொகுதி மறுவரையறை'],
].map(group => group.map(followingText));
const aliasesByToken = new Map(ARTICLE_QUERY_ALIASES.flatMap(group => group.map(term => [term, group])));

function groups(query) {
  return String(query || '').split(/\s+OR\s+/i).map(group =>
    (group.match(/"[^"]+"|[^\s]+/gu) || []).map(raw => ({ word: followingText(raw), exact: raw.startsWith('"') }))
      .filter(term => term.word && (term.exact || !STOP_WORDS.has(term.word)))
  ).filter(group => group.length);
}

export function articleMatchesTopic(article, topic) {
  const haystack = ` ${followingText([article.title, article.summary || article.description].filter(Boolean).join(' ').slice(0, 2600))} `;
  const contains = term => haystack.includes(` ${term} `);
  if ((Array.isArray(topic?.options?.excludeTerms) ? topic.options.excludeTerms : []).some(term => {
    const key = followingText(term);
    return key && contains(key);
  })) return false;
  return groups(topic?.query || topic?.name).some(group => group.every(({ word, exact }) =>
    (exact ? [word] : aliasesByToken.get(word) || [word]).some(contains)));
}

export function toFollowingArticle(article, from = 'local') {
  const title = String(article?.title || '').trim().slice(0, 320);
  const rawDate = article?.publishedAt ?? article?.pubDate;
  const publishedAt = typeof rawDate === 'number' ? rawDate : Date.parse(rawDate);
  if (!title || !Number.isFinite(publishedAt) || publishedAt <= 0) return null;
  const confidence = String(article?.publishedAtSource || article?.timestampSource || '').toLowerCase();
  if (/missing|fallback|invalid|fetch_time/i.test(confidence)) return null;
  let url;
  try {
    url = new URL(article.url || article.link);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key) || /^(fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
    }
  } catch { return null; }
  const link = url.href;
  return {
    id: String(article.id || link).slice(0, 512),
    title, url: link, link, publishedAt,
    source: String(article.source || article.publisher || url.hostname).slice(0, 120),
    summary: String(article.summary || article.description || '').replace(/<[^>]*>/g, ' ').slice(0, 450),
    provenance: from,
  };
}

function uniqueRows(articles, max = MAX_FOLLOWING_ARTICLES) {
  const seen = new Set();
  const seenHeadlines = new Set();
  return [...articles].sort((a, b) => b.publishedAt - a.publishedAt).filter(article => {
    const headline = followingText(article.title);
    if (seen.has(article.url) || seenHeadlines.has(headline)) return false;
    seen.add(article.url);
    seenHeadlines.add(headline);
    return true;
  }).slice(0, max);
}

export function normalizeFollowingFeed(items, topic, now = Date.now(), cached = false) {
  const maxAge = followingWindowMs(topic?.options?.timeRange);
  return uniqueRows((Array.isArray(items) ? items : []).map(item => toFollowingArticle(item,
    cached && ['local', 'retained-local'].includes(item?.provenance) ? 'retained-local' : 'remote'))
    .filter(item => item && item.publishedAt <= now && item.publishedAt >= now - maxAge));
}

export function projectFollowing(topics, newsData, retained, now = Date.now()) {
  const allLocal = Object.values(newsData || {}).flatMap(items => Array.isArray(items) ? items : [])
    .map(item => toFollowingArticle(item))
    .filter(item => item && item.publishedAt <= now);
  const topicNews = {};
  const byUrl = new Map();
  const titleToUrl = new Map();
  for (const topic of topics) {
    const maxAge = followingWindowMs(topic.options?.timeRange);
    const local = uniqueRows(allLocal.filter(item => item.publishedAt >= now - maxAge && articleMatchesTopic(item, topic)));
    const remote = retained[topic.id]?.signature === topicSignature(topic)
      ? normalizeFollowingFeed(retained[topic.id].articles, topic, now, true)
      : [];
    const articles = uniqueRows([...local, ...remote]);
    topicNews[topic.id] = articles;
    for (const item of articles) {
      const headline = followingText(item.title);
      const canonical = byUrl.has(item.url) ? item.url : titleToUrl.get(headline) || item.url;
      const existing = byUrl.get(canonical);
      if (existing) existing.topicIds.push(topic.id);
      else {
        byUrl.set(canonical, { ...item, topicIds: [topic.id] });
        titleToUrl.set(headline, canonical);
      }
    }
  }
  return {
    topicNews,
    updates: [...byUrl.values()].sort((a, b) => b.publishedAt - a.publishedAt).slice(0, 80)
  };
}

export function readFollowingCache(storage, topics, now = Date.now()) {
  try {
    const source = JSON.parse(storage?.getItem(FOLLOWING_CACHE_KEY) || '{}');
    return Object.fromEntries(topics.slice(0, MAX_FOLLOWING_CACHE_TOPICS).flatMap(topic => {
      const entry = source?.[topic.id];
      if (!entry || entry.signature !== topicSignature(topic)) return [];
      const articles = normalizeFollowingFeed(entry.articles, topic, now, true);
      return articles.length ? [[topic.id, { signature: entry.signature, articles, checkedAt: entry.checkedAt }]] : [];
    }));
  } catch { return {}; }
}

export function writeFollowingCache(storage, cache) {
  try {
    const entries = Object.entries(cache).sort(([, a], [, b]) => (b.checkedAt || 0) - (a.checkedAt || 0))
      .slice(0, MAX_FOLLOWING_CACHE_TOPICS);
    storage?.setItem(FOLLOWING_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch { /* Storage denial must not prevent Following from working in memory. */ }
}
