import {observeLocalOperation} from '../data/observability/localOperations.js';
import { distinguishesFollowingRevision, followingRevision, followingText, normalizeFollowingFeed, topicSignature } from './followingDesk.js';

export const FOLLOWING_WATCH_INTERVAL_MS = 15 * 60 * 1000;
export const FOLLOWING_NOTICE_KEY = 'newsapp.following.notice.v1';
export const FOLLOWING_ALERTS_KEY = 'newsapp.following.browser-alerts.v1';
const MAX_NOTICED = 384;

export function mergeFollowingLedger(topics, prior, incoming, now) {
  const entries = {};
  for (const topic of topics) {
    const signature = topicSignature(topic);
    const saved = prior[topic.id]?.signature === signature ? prior[topic.id] : null;
    const candidates = incoming[topic.id];
    const incomingRows = Array.isArray(candidates) ? candidates : candidates?.signature === signature ? candidates.articles : [];
    const articles = normalizeFollowingFeed([...incomingRows, ...(saved?.articles || [])], topic, now, true);
    if (!articles.length) continue;
    entries[topic.id] = saved && JSON.stringify(saved.articles) === JSON.stringify(articles)
      ? saved : { signature, articles, checkedAt: now };
  }
  return Object.keys(entries).length === Object.keys(prior).length &&
    Object.keys(entries).every(id => entries[id] === prior[id]) ? prior : entries;
}

export function readFollowingNotices(storage) {
  try {
    const value = JSON.parse(storage?.getItem(FOLLOWING_NOTICE_KEY) || '{}');
    return {
      topics: value?.topics && typeof value.topics === 'object' ? value.topics : {},
      seen: Array.isArray(value?.seen) ? value.seen.filter(row => row?.url && Number.isFinite(row.publishedAt)).slice(-MAX_NOTICED) : [],
    };
  } catch {
    return { topics: {}, seen: [] };
  }
}

function noticeStoryRecord(article) {
  return {
    title: String(article.title || '').slice(0, 300),
    url: String(article.url || '').slice(0, 2048),
    publishedAt: article.publishedAt,
    storyKey: article.storyKey,
    ...(followingRevision(article)?{civicRevision:followingRevision(article)}:{}),
    storyStartedAt: article.storyStartedAt,
    storyFactTitles: (article.storyFactTitles || []).filter(title => typeof title === 'string').slice(0, 6),
    storyAliases: noticeAliases(article).slice(0, 5),
  };
}

function noticeAliases(article) {
  const revision=followingRevision(article);
  if(revision)return ['civic-updated:'+revision];
  return [...new Set([article.storyKey, ...(article.storyAliases || []),
    article.url && 'url:' + article.url].filter(key => typeof key === 'string' && key.startsWith('url:') && key.length <= 2052))];
}

function sameNotice(left, right, sameStory) {
  if(distinguishesFollowingRevision(left,right))return false;
  const known = new Set(noticeAliases(left));
  return noticeAliases(right).some(key => known.has(key)) || sameStory(left, right);
}

function exactNoticeMatch(left, right) {
  if (left.url === right.url || (left.storyKey && left.storyKey === right.storyKey)) return true;
  return Math.abs(left.publishedAt - right.publishedAt) < 36 * 3_600_000 &&
    followingText(left.title) === followingText(right.title);
}

export function planFollowingNotices(book, followedTopics, updates, now, sameStory = exactNoticeMatch) {
  const topics = {};
  for (const topic of followedTopics) {
    const signature = topicSignature(topic);
    const saved = book.topics[topic.id];
    // A first watch benefits from existing articles without ringing a bell
    // for the initial backlog. Persist that baseline across app restarts.
    topics[topic.id] = saved?.signature === signature && Number.isFinite(saved.since)
      ? saved : { signature, since: now };
  }
  const seen = [...book.seen];
  const fresh = [];
  for (const article of [...updates].reverse()) {
    if (!article.topicIds?.some(id => topics[id] && (article.storyStartedAt ?? article.publishedAt) > topics[id].since)) continue;
    const priorIndex = seen.findIndex(row => sameNotice(row, article, sameStory));
    if (priorIndex >= 0) {
      const prior = seen[priorIndex];
      seen[priorIndex] = {
        ...prior,
        storyAliases: [...new Set([...noticeAliases(prior), ...noticeAliases(article)])].slice(0, 5),
        storyFactTitles: [...new Set([...(prior.storyFactTitles || []), ...(article.storyFactTitles || [])])].slice(0, 6),
      };
      continue;
    }
    seen.push(noticeStoryRecord(article));
    fresh.push(article);
  }
  return { book: { topics, seen: seen.slice(-MAX_NOTICED) }, fresh };
}

export function claimFollowingNotices(storage, memory, topics, updates, now, sameStory = exactNoticeMatch) {
  // The optional caller-held Web Lock makes this read/claim/write atomic
  // across tabs. Keep in-memory continuity if storage writes aren't allowed.
  const persisted = readFollowingNotices(storage);
  const prior = {
    topics: { ...memory.topics, ...persisted.topics },
    seen: [...new Map([...memory.seen, ...persisted.seen].map(row => [followingRevision(row)||row.url, row])).values()].slice(-MAX_NOTICED),
  };
  const { book, fresh } = planFollowingNotices(prior, topics, updates, now, sameStory);
  try {
    const next = JSON.stringify(book);
    if (storage?.getItem(FOLLOWING_NOTICE_KEY) !== next) {storage?.setItem(FOLLOWING_NOTICE_KEY, next);observeLocalOperation('following','notice-ledger-write',!!storage,'STORE-03',{coalesce:true});}
  } catch { observeLocalOperation('following','notice-ledger-write',false,'STORE-03',{coalesce:true}); /* Session still stays consistent if storage is denied. */ }
  return { book, fresh };
}
