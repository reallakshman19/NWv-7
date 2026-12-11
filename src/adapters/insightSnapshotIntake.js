import {INSIGHT_SNAPSHOT_HOURS,INSIGHT_SNAPSHOT_MS,isInsightSnapshotReportCurrent,pruneInsightRevisions} from '../services/insightRetention.js';
const H = 3_600_000;

export const INSIGHT_SNAPSHOT_SLOT_NAMES = ['now', 'minus4h', 'minus12h', 'minus24h', 'minus36h', 'minus48h'];
export const INSIGHT_SNAPSHOT_MAX_STORIES_PER_SLOT = 40;

const SLOT_WINDOWS = {
  now:      { min: 0,  max: 4  * H, center: 2  * H },
  minus4h:  { min: 4  * H, max: 12 * H, center: 8  * H },
  minus12h: { min: 12 * H, max: 24 * H, center: 18 * H },
  minus24h: { min: 24 * H, max: 36 * H, center: 30 * H },
  minus36h: { min: 36 * H, max: 48 * H, center: 42 * H },
  minus48h: { min: 48 * H, max: 60 * H, center: 54 * H },
};

// Reuse a projected immutable snapshot pool until its next actual slot boundary.
// Recheck on backward clock changes; no polling timer or publication mutation.
export function createSlotProjectionCache(build, getRows, retentionMs=INSIGHT_SNAPSHOT_MS) {
  let cached=null,observedAt=0,expiresAt=0;
  return (now=Date.now())=>{
    if(cached && now>=observedAt && now<expiresAt)return cached;
    cached=build(now);observedAt=now;expiresAt=Infinity;
    for(const row of getRows()||[]){
      const stamp=Number(row?.publishedAt || row?.published_at || row?.pubDate || row?.date);
      if(!Number.isFinite(stamp)||stamp<=0)continue;
      const boundary=[stamp,stamp+4*H,stamp+12*H,stamp+24*H,stamp+36*H,stamp+48*H,stamp+retentionMs+1].filter(at=>at>now).sort((a,b)=>a-b)[0];
      if(boundary!==undefined)expiresAt=Math.min(expiresAt,boundary);
    }
    return cached;
  };
}

const DEFAULT_INTAKE_OPTIONS = {
  minStoriesPerSlot: 12,
  maxStoriesPerSlot: INSIGHT_SNAPSHOT_MAX_STORIES_PER_SLOT,
  maxFallbackAgeHours: INSIGHT_SNAPSHOT_HOURS,
};

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function asNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeText(value, fallback = '') {
  const text = String(value || '').trim();
  return text || fallback;
}

function normalizeSourceGroup(story) {
  return normalizeText(
    story?.sourceGroup ||
    story?.source ||
    story?.publisher ||
    story?.provider ||
    'unknown_source',
    'unknown_source'
  )
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'unknown_source';
}

function normalizeUrl(story, index) {
  return normalizeText(
    story?.url ||
    story?.link ||
    story?.guid ||
    (story?.id && `snapshot://story/${story.id}`) ||
    `snapshot://story/index-${index}`
  );
}

export function normalizeSnapshotStory(story, index = 0) {
  const title = normalizeText(story?.title || story?.headline || story?.name);
  const summary = normalizeText(story?.summary || story?.description || story?.content || story?.excerpt);

  return {
    ...story,
    id: normalizeText(story?.id || story?.guid || story?.url || story?.link || `snapshot-story-${index}`),
    title,
    summary,
    source: normalizeText(story?.source || story?.publisher || story?.provider || story?.sourceGroup, 'Unknown source'),
    sourceGroup: normalizeSourceGroup(story),
    url: normalizeUrl(story, index),
    publishedAt: asNumber(story?.publishedAt || story?.published_at || story?.pubDate || story?.date),
    category: normalizeText(story?.category || story?.section || story?.topic || 'general', 'general'),
    region: normalizeText(story?.region || story?.country || ''),
    language: normalizeText(story?.language || 'en', 'en'),
  };
}

export function getSnapshotStoryAgeMs(story, nowMs = Date.now()) {
  return nowMs - asNumber(story?.publishedAt);
}

export function getSnapshotStorySlot(story, nowMs = Date.now()) {
  const ageMs = getSnapshotStoryAgeMs(story, nowMs);

  if(ageMs>INSIGHT_SNAPSHOT_MS)return 'older';
  if(ageMs===INSIGHT_SNAPSHOT_MS)return 'minus48h';
  for (const slot of INSIGHT_SNAPSHOT_SLOT_NAMES) {
    const win = SLOT_WINDOWS[slot];
    if (ageMs >= win.min && ageMs < win.max) return slot;
  }

  return ageMs >= 0 ? 'older' : 'future';
}

export function isValidSnapshotStory(story) {
  const confidence = normalizeText(story?.timestampConfidence || story?.publishedAtConfidence).toLowerCase();
  const source = normalizeText(story?.publishedAtSource || story?.timestampSource).toLowerCase();
  if (['low', 'unknown', 'fallback'].includes(confidence) ||
      ['missing', 'invalid', 'unknown', 'fetch_time_fallback', 'fetch_fallback', 'fetchedat', 'updated_parsed'].includes(source)) return false;
  return Boolean(
    normalizeText(story?.title || story?.headline) &&
    normalizeText(story?.url || story?.link || story?.guid || story?.id) &&
    asNumber(story?.publishedAt || story?.published_at || story?.pubDate || story?.date) > 0
  );
}

function sortBySlotFit(stories, slot, nowMs) {
  const win = SLOT_WINDOWS[slot];

  return [...stories].sort((a, b) => {
    const aAge = getSnapshotStoryAgeMs(a, nowMs);
    const bAge = getSnapshotStoryAgeMs(b, nowMs);
    const aDistance = Math.abs(aAge - win.center);
    const bDistance = Math.abs(bAge - win.center);

    if (aDistance !== bDistance) return aDistance - bDistance;

    const bPublished = asNumber(b.publishedAt);
    const aPublished = asNumber(a.publishedAt);
    if (bPublished !== aPublished) return bPublished - aPublished;

    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

function uniqueStories(stories) {
  const seen = new Set();
  const result = [];

  for (const story of stories) {
    const key = normalizeText(story.url || story.link || story.id || story.title).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(story);
  }

  return result;
}

export function getSnapshotPoolHealth(snapshot, nowMs = Date.now()) {
  const normalizedStories = safeArray(snapshot?.stories)
    .map((story, index) => normalizeSnapshotStory(story, index))
    .filter(isValidSnapshotStory).filter(row=>isInsightSnapshotReportCurrent(row,nowMs)).map(row=>pruneInsightRevisions(row,nowMs,true));

  const bySlot = {
    now: [],
    minus4h: [],
    minus12h: [],
    minus24h: [],
    minus36h: [],
    minus48h: [],
    older: [],
    future: [],
  };

  for (const story of normalizedStories) {
    const slot = getSnapshotStorySlot(story, nowMs);
    bySlot[slot].push(story);
  }

  const sourceGroups = new Set(normalizedStories.map(story => story.sourceGroup));
  const categories = new Set(normalizedStories.map(story => story.category));

  return {
    totalStories: normalizedStories.length,
    sourceGroupCount: sourceGroups.size,
    categoryCount: categories.size,
    slots: Object.fromEntries(
      Object.entries(bySlot).map(([slot, stories]) => [slot, stories.length])
    ),
    bySlot,
    usable24hStories:
      bySlot.now.length +
      bySlot.minus4h.length +
      bySlot.minus12h.length +
      bySlot.minus24h.length,
  };
}

export function selectSnapshotStoriesForSlot(snapshot, slot, options = {}) {
  const opts = {
    ...DEFAULT_INTAKE_OPTIONS,
    ...options,
  };

  const nowMs = asNumber(opts.nowMs, Date.now());
  if (!INSIGHT_SNAPSHOT_SLOT_NAMES.includes(slot)) return [];
  const health = getSnapshotPoolHealth(snapshot, nowMs);
  const maxFallbackAgeMs = Math.min(opts.maxFallbackAgeHours,INSIGHT_SNAPSHOT_HOURS) * H;
  const withinRetention = story => isInsightSnapshotReportCurrent(story,nowMs)&&getSnapshotStoryAgeMs(story, nowMs) <= maxFallbackAgeMs;
  const direct = (health.bySlot[slot] || []).filter(withinRetention);
  const fallbackPool = health.bySlot.now
    .concat(health.bySlot.minus4h)
    .concat(health.bySlot.minus12h)
    .concat(health.bySlot.minus24h)
    .concat(health.bySlot.minus36h)
    .concat(health.bySlot.minus48h)
    .concat(health.bySlot.older)
    .filter(withinRetention);

  const directSorted = sortBySlotFit(direct, slot, nowMs);
  const selected = uniqueStories(directSorted).slice(0, opts.maxStoriesPerSlot);

  if (selected.length >= Math.min(opts.minStoriesPerSlot, opts.maxStoriesPerSlot)) {
    return selected.map(story => ({
      ...story,
      _snapshotIntake: {
        requestedSlot: slot,
        selectedFromSlot: getSnapshotStorySlot(story, nowMs),
        fallback: false,
        poolHealth: health.slots,
      },
    }));
  }

  const selectedKeys = new Set(selected.map(story => normalizeText(story.url || story.id || story.title).toLowerCase()));
  const fallbackCandidates = sortBySlotFit(fallbackPool, slot, nowMs)
    .filter(story => !selectedKeys.has(normalizeText(story.url || story.id || story.title).toLowerCase()));

  const filled = uniqueStories([...selected, ...fallbackCandidates])
    .slice(0, opts.maxStoriesPerSlot);

  return filled.map(story => {
    const selectedFromSlot = getSnapshotStorySlot(story, nowMs);

    return {
      ...story,
      _snapshotIntake: {
        requestedSlot: slot,
        selectedFromSlot,
        fallback: selectedFromSlot !== slot,
        fallbackReason: selected.length < opts.minStoriesPerSlot
          ? `slot ${slot} below minimum ${opts.minStoriesPerSlot}`
          : '',
        poolHealth: health.slots,
      },
    };
  });
}

export function getSnapshotIntakeSummary(snapshot, options = {}) {
  const nowMs = asNumber(options.nowMs, Date.now());
  const health = getSnapshotPoolHealth(snapshot, nowMs);

  const selectedBySlot = Object.fromEntries(
    INSIGHT_SNAPSHOT_SLOT_NAMES.map(slot => [
      slot,
      selectSnapshotStoriesForSlot(snapshot, slot, { ...options, nowMs }).length,
    ])
  );

  return {
    totalStories: health.totalStories,
    usable24hStories: health.usable24hStories,
    sourceGroupCount: health.sourceGroupCount,
    categoryCount: health.categoryCount,
    directSlots: health.slots,
    selectedBySlot,
    minStoriesPerSlot: options.minStoriesPerSlot || DEFAULT_INTAKE_OPTIONS.minStoriesPerSlot,
    maxStoriesPerSlot: options.maxStoriesPerSlot || DEFAULT_INTAKE_OPTIONS.maxStoriesPerSlot,
  };
}

export default selectSnapshotStoriesForSlot;
