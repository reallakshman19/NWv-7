// Every report found for a topic, kept on this device in a compact form. The
// 32-story ledger in followingDesk still owns read state and notices.
import { articleMatchesTopic, followingRevision, followingText, followingWindowMs, toFollowingArticle } from './followingDesk.js';

export const FOLLOWING_ARCHIVE_KEY = 'newsapp.following.reports.v1';
export const MAX_REPORTS_PER_TOPIC = 120;
export const ARCHIVE_BUDGET = 1_500_000;
const MAX_TOPICS = 24;
const DAY = 86_400_000;
const newestFirst = (a, b) => b.publishedAt - a.publishedAt || (a.url < b.url ? -1 : 1);

/** Window and leave-out words can change without losing what was found. */
export const archiveSignature = topic => JSON.stringify([followingText(topic?.query || topic?.name), (topic?.options?.includeTerms || []).map(followingText).sort(),
  String(topic?.options?.country || ''), String(topic?.options?.lang || '')]);

function toReport(raw, from, seenAt, lane = '') {
  const row = toFollowingArticle(raw, from, false, lane);
  if (!row) return null;
  const image = String(raw.image || raw.imageUrl || '');
  const summary = row.summary.replace(/\s+/g, ' ').trim();
  const repeatsTitle = followingText(summary).startsWith(followingText(row.title).slice(0, 40));
  const revision = followingRevision(row);
  return {
    url: row.url, title: row.title, source: row.source, publishedAt: row.publishedAt, seenAt, from: raw.from || from,
    ...(row.sport ? { sport: row.sport } : {}),
    ...(summary && !repeatsTitle ? { summary: summary.slice(0, 220) } : {}),
    ...(/^https:\/\//.test(image) && image.length < 600 ? { image } : {}),
    ...(revision ? { civicRevision: revision, followingFeed: 'civic' } : row.followingFeed ? { followingFeed: row.followingFeed } : {}),
  };
}

/** Same page, or the same headline from the same publisher under another link. */
const identities = row => (row.civicRevision ? [row.civicRevision] : [row.url, `${followingText(row.source)}|${followingText(row.title)}`]);

/**
 * When there are too many, at most half the places go to the last 24 hours if
 * older reports need them, and earlier days share the rest evenly. Otherwise
 * one busy day would push out the rest of the week.
 */
function fairShare(rows, now) {
  if (rows.length <= MAX_REPORTS_PER_TOPIC) return rows;
  const today = rows.filter(row => now - row.publishedAt < DAY);
  const days = new Map();
  for (const row of rows.slice(today.length)) {
    const day = Math.floor(row.publishedAt / DAY);
    days.set(day, [...(days.get(day) || []), row]);
  }
  const kept = today.slice(0, Math.max(MAX_REPORTS_PER_TOPIC / 2, MAX_REPORTS_PER_TOPIC - (rows.length - today.length)));
  for (let place = 0; kept.length < MAX_REPORTS_PER_TOPIC; place += 1) {
    kept.push(...[...days.values()].flatMap(day => day.slice(place, place + 1)).slice(0, MAX_REPORTS_PER_TOPIC - kept.length));
  }
  return kept.sort(newestFirst);
}

function combine(topic, rows, now) {
  const oldest = now - followingWindowMs(topic.options?.timeRange);
  const known = new Map();
  const out = [];
  for (const row of rows) {
    if (row.publishedAt > now || row.publishedAt < oldest || !passes(row, topic)) continue;
    const keys = identities(row);
    const same = keys.map(key => known.get(key)).find(Boolean);
    if (same) {
      if (!same.image && row.image) same.image = row.image;
      if (!same.summary && row.summary) same.summary = row.summary;
      if (!same.sport && row.sport) same.sport = row.sport;
      keys.forEach(key => known.set(key, same));
      continue;
    }
    const kept = { ...row, seenAt: row.seenAt || now };
    out.push(kept);
    keys.forEach(key => known.set(key, kept));
  }
  return fairShare(out.sort(newestFirst), now);
}

/** A leave-out word added later also applies to what was already saved. */
function passes(row, topic) {
  const text = ` ${followingText(`${row.title} ${row.summary || ''}`)} `;
  return !(topic.options?.excludeTerms || []).some(term => { const key = followingText(term); return key && text.includes(` ${key} `); });
}

const fingerprint = rows => rows.map(row => `${row.civicRevision || row.url}|${row.image ? 1 : 0}${row.summary ? 1 : 0}${row.sport || ''}`).join('\n');

/** Returns the same object when nothing changed, so grouping is not repeated. */
export function mergeArchive(archive, topics, additions, now = Date.now()) {
  const next = {};
  let changed = Object.keys(archive).length !== topics.filter(topic => archive[topic.id]).length;
  for (const topic of topics) {
    const signature = archiveSignature(topic);
    const prior = archive[topic.id]?.signature === signature ? archive[topic.id] : null;
    const rows = combine(topic, [...(prior?.rows || []), ...(additions[topic.id] || [])], now);
    if (prior && fingerprint(prior.rows) === fingerprint(rows)) { next[topic.id] = prior; continue; }
    if (!rows.length && !archive[topic.id]) continue;
    changed = true;
    if (rows.length) next[topic.id] = { signature, rows };
  }
  return changed ? next : archive;
}

/** Reports the app has already loaded for its other tabs. Nothing leaves the device. */
export function localReports(topics, newsData, now = 0) {
  if (!topics.length) return {};
  const rows = Object.entries(newsData || {}).flatMap(([lane, items]) => (Array.isArray(items) ? items : []).map(item => toReport(item, 'local', now, lane))).filter(Boolean);
  return Object.fromEntries(topics.map(topic => [topic.id, rows.filter(row => articleMatchesTopic(row, topic))]));
}

export const searchedReports = (items, now = Date.now()) => (Array.isArray(items) ? items : []).map(item => toReport(item, 'web', now)).filter(Boolean);

export function readArchive(storage, topics, now = Date.now()) {
  try {
    const saved = JSON.parse(storage?.getItem(FOLLOWING_ARCHIVE_KEY) || '{}');
    const rows = Object.fromEntries(topics.slice(0, MAX_TOPICS).flatMap(topic => {
      const entry = saved?.[topic.id];
      if (entry?.signature !== archiveSignature(topic) || !Array.isArray(entry.rows)) return [];
      return [[topic.id, entry.rows.flatMap(row => {
        const clean = toReport(row, 'web', Number(row?.seenAt) || now, row?.followingFeed ? 'publishedLocalCivic' : '');
        return clean ? [clean] : [];
      })]];
    }));
    return mergeArchive({}, topics, rows, now);
  } catch { return {}; }
}

export function writeArchive(storage, archive) {
  // Rather than let a long list of busy topics fill the browser's storage,
  // keep fewer of the oldest reports for each.
  for (const limit of [MAX_REPORTS_PER_TOPIC, 80, 50, 30, 15]) {
    const text = JSON.stringify(Object.fromEntries(Object.entries(archive).slice(0, MAX_TOPICS).map(([id, entry]) => [id, { ...entry, rows: entry.rows.slice(0, limit) }])));
    if (text.length > ARCHIVE_BUDGET) continue;
    try { storage?.setItem(FOLLOWING_ARCHIVE_KEY, text); return limit; } catch { /* full: try fewer */ }
  }
  return 0;
}
