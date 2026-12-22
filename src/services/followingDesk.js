import { canonicalNewsUrl, newsIdentityConflict, newsUrl, sameNewsArticle } from './newsStoryIdentity.js';
import { compareStorySimilarity } from '../utils/similarity.js';

const DAY = 86_400_000;
export const MAX_FOLLOWING_ARTICLES = 32;
export const MAX_FOLLOWING_CACHE_TOPICS = 24;
export const FOLLOWING_CACHE_KEY = 'newsapp.following.retained.v1';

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
    (Array.isArray(topic?.options?.excludeTerms) ? topic.options.excludeTerms : []).map(followingText).filter(Boolean).sort(),
    ...(topic?.options?.includeTerms?.length ? [topic.options.includeTerms.map(followingText).sort()] : []),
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

// Sports desks rarely name the sport: "Pooran named LSG captain" is cricket
// because it came from a cricket feed or section, not because it says so.
const SPORT_SECTIONS = [
  ['cricket', /\/cricket(?:\/|$)|cricinfo\.com\//i, 'cricket'],
  ['football', /\/(?:football|soccer)(?:\/|$)/i, 'football'],
  ['tennis', /\/tennis(?:\/|$)/i, 'tennis'],
  ['f1', /\/(?:f1|formula-?(?:1|one))(?:\/|$)/i, 'f1 formula 1 formula one motorsport'],
  ['badminton', /\/badminton(?:\/|$)/i, 'badminton'],
  ['chess', /\/chess(?:\/|$)|chessbase\.com\//i, 'chess'],
  ['motorsport', /\/motorsports?(?:\/|$)/i, 'motorsport'],
];
const sportWords = sport => SPORT_SECTIONS.find(([id]) => id === sport)?.[2] || '';

/** The sport of a Hub story: its publisher's own section, else the feed's. */
function sportOf(article) {
  if (!article?.hubGroup) return sportWords(article?.sport) ? article.sport : '';
  const url = String(article.url || article.link || '');
  const section = SPORT_SECTIONS.find(([, path]) => path.test(url))?.[0];
  return section || (sportWords(article.hubGroup) ? article.hubGroup : '');
}

export function articleMatchesTopic(article, topic) {
  const text = followingText([article.title, article.summary || article.description].filter(Boolean).join(' ').slice(0, 2600));
  const haystack = ` ${text} ${sportWords(article.sport)} `;
  const contains = term => haystack.includes(` ${term} `);
  if ((Array.isArray(topic?.options?.excludeTerms) ? topic.options.excludeTerms : []).some(term => {
    const key = followingText(term);
    return key && contains(key);
  })) return false;
  const names = (Array.isArray(topic?.options?.includeTerms) ? topic.options.includeTerms : []).map(name => ({ word: followingText(name), exact: true })).filter(name => name.word);
  return [...groups(topic?.query || topic?.name), ...names.map(name => [name])].some(group => group.every(({ word, exact }) =>
    (exact ? [word] : aliasesByToken.get(word) || [word]).some(contains)));
}

const MAX_STORY_ALIASES = 12;
const MAX_FACT_TITLES = 4;
const EXACT_HEADLINE_WINDOW = 36 * 3_600_000;
const FUZZY_HEADLINE_WINDOW = 12 * 3_600_000;
const HEADLINE_OPTIONS = { newsIdentity: true, minimumSharedTokens: 5, similarityThreshold: 0.84 };
const OPPOSING_WORDS = [
  [/\b(?:rejects?|rejected|denies|denied|dismisses|dismissed|blocks?|blocked)\b/i, /\b(?:accepts?|accepted|grants?|granted|approves?|approved|clears?|cleared)\b/i],
  [/\b(?:shuts?|closed?|closes|closure|halts?|halted|suspends?|suspended)\b/i, /\b(?:reopens?|reopened|resumes?|resumed|restores?|restored)\b/i],
  [/\b(?:rises?|rose|raises?|raised|increases?|increased|gains?|gained)\b/i, /\b(?:falls?|fell|reduces?|reduced|decreases?|decreased|drops?|dropped|cuts?)\b/i],
];

function urlStoryKey(article) {
  const url = canonicalNewsUrl(article?.url || article?.link);
  return url && url.length <= 2048 ? `url:${url}` : '';
}

export function followingRevision(article) {
  const value=article?.civicRevision;
  return typeof value==='string'&&/^civic-[a-z0-9-]{1,96}:\d{12,14}$/i.test(value)?value:null;
}
export function distinguishesFollowingRevision(left,right) {
  const a=followingRevision(left),b=followingRevision(right);
  if(!a&&!b)return false;
  if(a&&b)return a!==b;
  // An undifferentiated older copy is not the same as a published
  // amendment. Only accept an exact, contemporaneous article mirror.
  return !sameNewsArticle(left,right)||followingText(left?.title)!==followingText(right?.title)||
    Math.abs(Number(left?.publishedAt)-Number(right?.publishedAt))>2*3600000;
}

function restoredAliases(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.slice(0, MAX_STORY_ALIASES).flatMap(value => {
    if (typeof value !== 'string' || !value.startsWith('url:')) return [];
    const key = urlStoryKey({ url: value.slice(4) });
    return key ? [key] : [];
  }))];
}

export function toFollowingArticle(article, from = 'local', cached = false, trustedLane = '') {
  const title = String(article?.title || '').trim().slice(0, 320);
  const rawDate = article?.publishedAt ?? article?.pubDate;
  const publishedAt = typeof rawDate === 'number' ? rawDate : Date.parse(rawDate);
  if (!title || !Number.isFinite(publishedAt) || publishedAt <= 0) return null;
  const confidence = String(article?.publishedAtSource || article?.timestampSource || '').toLowerCase();
  if (/missing|fallback|invalid|fetch_time/i.test(confidence) || String(article?.timestampConfidence||'').toLowerCase()==='low') return null;
  const url = newsUrl(article) || canonicalNewsUrl(article.url || article.link);
  if (!url || url.length > 2048) return null;
  const revision=(cached||trustedLane==='publishedLocalCivic')&&article.followingFeed==='civic'?followingRevision(article):null;
  const feedLabel=(cached||trustedLane==='publishedLocalCivic')&&['civic','city-local'].includes(article.followingFeed)?article.followingFeed:null;
  const ownKey = revision?'civic-updated:'+revision:urlStoryKey({ url });
  const aliases = cached ? restoredAliases(article.storyAliases) : [];
  const storyKey = !revision&&aliases.includes(article.storyKey) ? article.storyKey : ownKey;
  const storyStartedAt = cached && Number.isFinite(article.storyStartedAt)
    && article.storyStartedAt > 0 && article.storyStartedAt <= publishedAt
    ? article.storyStartedAt : publishedAt;
  const parsed = new URL(url);
  const sport = sportOf(article);
  return {
    id: String(article.id || url).slice(0, 512),
    title, url, link: url, publishedAt,
    source: String(article.source || article.publisher || parsed.hostname).slice(0, 120),
    summary: String(article.summary || article.description || '').replace(/<[^>]*>/g, ' ').slice(0, 450),
    provenance: from,
    ...(sport ? { sport } : {}),
    ...(feedLabel?{followingFeed:feedLabel}:{}),
    ...(revision?{civicRevision:revision}:{}),
    ...(article.eventDate || article.eventStartAt || article.eventStartDate
      ? { eventDate: article.eventDate || article.eventStartAt || article.eventStartDate } : {}),
    ...(article.city || article.location?.city || article.geo?.city
      ? { city: String(article.city || article.location?.city || article.geo?.city).slice(0, 100) } : {}),
    storyKey,
    storyStartedAt,
    storyFactTitles: collectFactTitles([title, ...(cached ? storedFactTitles(article.storyFactTitles) : [])]),
    storyAliases: [...new Set([storyKey, ownKey, ...(revision?[]:aliases)])].slice(0, MAX_STORY_ALIASES),
  };
}

function newsNumbers(headline) {
  return [...new Set((headline.match(/\p{N}+(?:[.,]\p{N}+)*/gu) || []).map(value => value.replace(/,/g, '')))].sort();
}

function storedFactTitles(values) {
  return Array.isArray(values) ? values.slice(0, MAX_FACT_TITLES)
    .filter(value => typeof value === 'string').map(value => value.slice(0, 320)) : [];
}

function collectFactTitles(values) {
  return [...new Set(values)].filter(title => newsNumbers(title).length
    || OPPOSING_WORDS.some(choices => choices.some(pattern => pattern.test(title)))
    || /\b(?:not|never|no longer)\b/i.test(title)).slice(0, MAX_FACT_TITLES);
}

function hasUpdateConflict(leftTitle, rightTitle) {
  const numbersA = newsNumbers(leftTitle);
  const numbersB = newsNumbers(rightTitle);
  if (numbersA.length && numbersB.length && numbersA.join('|') !== numbersB.join('|')) return true;
  for (const [positive, negative] of OPPOSING_WORDS) {
    if ((positive.test(leftTitle) && negative.test(rightTitle)) || (positive.test(rightTitle) && negative.test(leftTitle))) return true;
  }
  return /\b(?:not|never|no longer)\b/i.test(leftTitle) !== /\b(?:not|never|no longer)\b/i.test(rightTitle);
}

/**
 * Following adds recency and factual-change guards around the app's existing
 * news identity/comparison. Same canonical article is evergreen; distinct URLs
 * only merge on strong same-episode evidence. No global headline-only key.
 */
export function sameFollowingStory(left, right) {
  if (!left || !right || newsIdentityConflict(left, right)) return false;
  if (distinguishesFollowingRevision(left,right)) return false;
  if (followingRevision(left) && followingRevision(left)===followingRevision(right)) return true;
  if (sameNewsArticle(left, right)) return true;
  const leftTitle = String(left.title || '').trim();
  const rightTitle = String(right.title || '').trim();
  const leftAt = Number(left.publishedAt);
  const rightAt = Number(right.publishedAt);
  if (!leftTitle || !rightTitle || !(leftAt > 0) || !(rightAt > 0)) return false;
  const ageGap = Math.abs(leftAt - rightAt);
  if (ageGap > EXACT_HEADLINE_WINDOW) return false;
  const leftFacts = [leftTitle, ...storedFactTitles(left.storyFactTitles)];
  const rightFacts = [rightTitle, ...storedFactTitles(right.storyFactTitles)];
  if (leftFacts.some(a => rightFacts.some(b => hasUpdateConflict(a, b)))) return false;

  const title = followingText(leftTitle);
  const rightNormalized = followingText(rightTitle);
  if (title === rightNormalized && title.length >= 22 && title.split(' ').length >= 4) return true;
  if (ageGap > FUZZY_HEADLINE_WINDOW) return false;

  // Do not let similar unrelated subtitles override the headline comparison.
  // The shared fuzzy matcher tokenizes Latin text; require exact Unicode
  // words above for scripts whose tokens that matcher cannot represent.
  const similarity = compareStorySimilarity(
    { title: leftTitle, url: left.url, publishedAt: leftAt },
    { title: rightTitle, url: right.url, publishedAt: rightAt },
    HEADLINE_OPTIONS
  );
  return similarity.isDuplicate && similarity.sharedTokenCount >= 5 && similarity.tokenOverlap >= 0.82;
}

function stableRowOrder(a, b) {
  return a.publishedAt - b.publishedAt || a.url.localeCompare(b.url)
    || a.title.localeCompare(b.title) || a.provenance.localeCompare(b.provenance);
}
const anchorOrder = (a, b) => a.storyStartedAt - b.storyStartedAt || a.storyKey.localeCompare(b.storyKey);

function mergeIdenticalUrls(rows) {
  const byUrl = new Map();
  for (const row of [...rows].sort(stableRowOrder)) {
    const identity=followingRevision(row)?'civic-updated:'+followingRevision(row):row.url;
    const existing = byUrl.get(identity);
    if (!existing) {
      byUrl.set(identity, { ...row, topicIds: [...new Set(row.topicIds || [])] });
      continue;
    }
    existing.topicIds = [...new Set([...existing.topicIds, ...(row.topicIds || [])])];
    if (anchorOrder(row, existing) < 0) {
      existing.storyKey = row.storyKey;
      existing.storyStartedAt = row.storyStartedAt;
    }
    existing.storyAliases = [...new Set([existing.storyKey, ...existing.storyAliases, ...row.storyAliases])].slice(0, MAX_STORY_ALIASES);
    existing.storyFactTitles = collectFactTitles([...existing.storyFactTitles, ...row.storyFactTitles]);
  }
  return [...byUrl.values()];
}

/** Complete-link: a shared middle headline cannot bridge two different events. */
function clusterFollowingRows(rows) {
  const clusters = [];
  for (const row of mergeIdenticalUrls(rows)) {
    const cluster = clusters.find(group => sameFollowingStory(group[0], row)
      && group.slice(1).every(member => sameFollowingStory(member, row)));
    if (cluster) cluster.push(row);
    else clusters.push([row]);
  }
  return clusters.map(members => {
    const versioned=members.filter(followingRevision);
    const anchor = (versioned.length?versioned:members).reduce((earliest, member) => anchorOrder(member, earliest) < 0 ? member : earliest);
    const preferred = versioned[0] || members.find(row => row.provenance === 'local') || members[0];
    const { storyKey, storyStartedAt } = anchor;
    const identity = {
      storyKey,
      storyStartedAt,
      ...(versioned.length?{civicRevision:followingRevision(anchor),followingFeed:'civic'}:{}),
      storyAliases: [...new Set([storyKey, ...members.flatMap(row => row.storyAliases).sort()])].slice(0, MAX_STORY_ALIASES),
      storyFactTitles: collectFactTitles(members.flatMap(row => row.storyFactTitles)),
      topicIds: [...new Set(members.flatMap(row => row.topicIds))].sort(),
    };
    return { summary: { ...preferred, ...identity }, members, identity };
  }).sort((a, b) =>
    b.identity.storyStartedAt - a.identity.storyStartedAt || stableRowOrder(a.summary, b.summary));
}

function boundedFeed(items, topic, now, cached) {
  const maxAge = followingWindowMs(topic?.options?.timeRange);
  return (Array.isArray(items) ? items : []).map(item => toFollowingArticle(item,
    cached && ['local', 'retained-local'].includes(item?.provenance) ? 'retained-local' : 'remote', cached))
    .filter(item => item && item.publishedAt <= now && item.publishedAt >= now - maxAge);
}

export function normalizeFollowingFeed(items, topic, now = Date.now(), cached = false) {
  return clusterFollowingRows(boundedFeed(items, topic, now, cached)).slice(0, MAX_FOLLOWING_ARTICLES).map(group => group.summary);
}

export function projectFollowing(topics, newsData, retained, now = Date.now()) {
  const localRows = Object.entries(newsData || {}).flatMap(([lane,items]) => Array.isArray(items)
    ? items.map(item=>toFollowingArticle(item,'local',false,lane)) : [])
    .filter(item => item && item.publishedAt <= now);
  // Match topics before combining identical URLs so alternate headlines can
  // independently contribute topic membership.
  const allLocal = [...new Map(localRows.map(item => [JSON.stringify([item.url, item.title, item.summary, item.publishedAt, followingRevision(item)]), item])).values()];
  const rows = [];
  for (const topic of topics) {
    const maxAge = followingWindowMs(topic.options?.timeRange);
    const local = allLocal.filter(item => item.publishedAt >= now - maxAge && articleMatchesTopic(item, topic));
    const remote = retained[topic.id]?.signature === topicSignature(topic)
      ? boundedFeed(retained[topic.id].articles, topic, now, true)
      : [];
    for (const item of [...local, ...remote]) rows.push({ ...item, topicIds: [topic.id] });
  }
  const groups = clusterFollowingRows(rows);
  return {
    topicNews: Object.fromEntries(topics.map(topic => [topic.id, groups
      .filter(group => group.identity.topicIds.includes(topic.id)).slice(0, MAX_FOLLOWING_ARTICLES)
      .map(group => {
        const inTopic = group.members.filter(member => member.topicIds.includes(topic.id));
        const maxAge = followingWindowMs(topic.options?.timeRange);
        // Identical-URL versions may have contributed different topic windows.
        // Use a publication belonging to this topic when the desk representative
        // is older than its configured window.
        const visible = inTopic.find(row => row.publishedAt >= now - maxAge && row.provenance === 'local')
          || inTopic.find(row => row.publishedAt >= now - maxAge)
          || rows.find(row => row.topicIds.includes(topic.id) && inTopic.some(member => member.url === row.url))
          || group.summary;
        return { ...visible, ...group.identity };
      })])),
    updates: groups.slice(0, 80).map(group => group.summary),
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
