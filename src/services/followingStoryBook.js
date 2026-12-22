// What the reader has done with stories: visited, opened, pinned, muted, and
// which ones have already rung. Device-only.
import { findMark } from './followingStories.js';

export const FOLLOWING_BOOK_KEY = 'newsapp.following.stories.v1';
const HOUR = 3_600_000;
const VISIT_GAP = 30 * 60_000;
const MAX_MARKS = 60;
const MAX_KEYS = 40;
const MAX_AGE = 32 * 24 * HOUR;
const DEVELOPMENT_PUBLISHERS = 3;

export function readStoryBook(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(FOLLOWING_BOOK_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, row]) => row && typeof row === 'object').map(([id, row]) => [id, {
      since: Number(row.since) || 0, at: Number(row.at) || 0,
      marks: (Array.isArray(row.marks) ? row.marks : []).filter(mark => Array.isArray(mark?.keys)).slice(0, MAX_MARKS),
    }]));
  } catch { return {}; }
}

export function writeStoryBook(storage, book) {
  try { storage?.setItem(FOLLOWING_BOOK_KEY, JSON.stringify(book)); return true; } catch { return false; }
}

const entry = (book, id) => book[id] || { since: 0, at: 0, marks: [] };

/** "New" means new since the previous visit, not since the last tap. */
export function visitTopics(book, ids, now) {
  let next = book;
  for (const id of ids) {
    const row = entry(next, id);
    if (row.at && now - row.at < VISIT_GAP) continue;
    next = { ...next, [id]: { ...row, since: row.at, at: now } };
  }
  return next;
}

/** Keeps the current visit open while the reader is on the page. */
export function markStory(book, topicId, story, change, now) {
  const row = entry(book, topicId);
  const prior = findMark(row.marks, story.keys);
  const mark = { ...prior, ...change, keys: [...new Set([...story.keys, ...(prior?.keys || [])])].slice(0, MAX_KEYS), at: now };
  const marks = [mark, ...row.marks.filter(item => item !== prior)].filter(item => now - item.at < MAX_AGE)
    .sort((a, b) => Boolean(b.pinned || b.muted) - Boolean(a.pinned || a.muted) || b.at - a.at).slice(0, MAX_MARKS);
  return { ...book, [topicId]: { ...row, marks } };
}

export function forgetTopics(book, topics) {
  const keep = new Set(topics.map(topic => topic.id));
  return Object.keys(book).every(id => keep.has(id)) ? book : Object.fromEntries(Object.entries(book).filter(([id]) => keep.has(id)));
}

export const DEFAULT_QUIET = Object.freeze({ on: false, from: '22:00', to: '07:00' });
const minutes = value => { const hit = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value)); return hit ? hit[1] * 60 + Number(hit[2]) : null; };
export function isQuiet(quiet, date = new Date()) {
  const from = minutes(quiet?.from);
  const to = minutes(quiet?.to);
  if (!quiet?.on || from === null || to === null || from === to) return false;
  const at = date.getHours() * 60 + date.getMinutes();
  return from < to ? at >= from && at < to : at >= from || at < to;
}

export const alertLevel = topic => (['all', 'major', 'off'].includes(topic?.options?.alerts) ? topic.options.alerts : 'all');

/**
 * One alert per story: when it starts, and again only when several more
 * publishers pick it up. `since` maps topic id to when watching began.
 */
export function planStoryAlerts(topics, storiesByTopic, book, since, now) {
  const alerts = [];
  let next = book;
  for (const topic of topics) {
    const level = alertLevel(topic);
    if (topic.options?.paused || !Number.isFinite(since[topic.id])) continue;
    for (const story of storiesByTopic[topic.id] || []) {
      const later = story.reports.filter(row => row.publishedAt > since[topic.id]);
      if (!later.length) continue;
      const mark = findMark(entry(next, topic.id).marks, story.keys);
      if (mark?.muted || (level === 'off' && !mark?.pinned) || (story.relevance === 'loose' && !mark?.pinned)) continue;
      const publishers = story.publishers.length;
      const started = later.length === story.reports.length;
      const needed = level === 'all' || mark?.pinned ? 1 : DEVELOPMENT_PUBLISHERS;
      const due = mark?.alerted ? publishers >= mark.alerted + DEVELOPMENT_PUBLISHERS
        : started || mark?.pinned ? publishers >= needed && new Set(later.map(row => row.source)).size > 0
          : new Set(later.map(row => row.source)).size >= DEVELOPMENT_PUBLISHERS;
      if (!due) continue;
      next = markStory(next, topic.id, story, { alerted: publishers }, now);
      const known = alerts.find(row => row.story.keys.some(key => story.keys.includes(key)));
      if (!known) alerts.push({ topic, story, developing: Boolean(mark?.alerted) || !started });
    }
  }
  return { alerts, book: next };
}
