import {sharedPublicationUrl,newestPublication} from '../utils/sharedPublication.js';
import {publicationFingerprint} from '../utils/publicationEdition.js';
// Buzz-only supplemental retention source. Never becomes Sections authority or
// a source of fresh Top Stories. The signed-off GitHub RSS snapshot remains separate.
const H = 60 * 60 * 1000;
const RETAINED_MAX_AGE_MS = 12 * H;
// The retained Pages sidecar is the only source for some Buzz categories.
// Allow an ordinary cold request to complete without exceeding a bounded deadline.
export const BUZZ_RETAINED_TIMEOUT_MS = 8_000;
const MAX_STORY_AGE_MS = 7 * 24 * H;
const MAX_SOCIAL_AGE_MS = 72 * H;
const MAX_BYTES = 3_000_000;
const MAX_ITEMS = 400;
// Two published files share this contract: the original Buzz lanes, and the
// Hub's extra categories, which have their own policy and publisher list.
const BUZZ = Object.freeze({ kind: 'buzz_rolling_retention', policy: 'buzz-retention-v1',
  sections: ['entertainment', 'social', 'technology'], path: 'newsdata/buzz_retained_latest.json', origin: 'github_rss_rolling' });
const HUB = Object.freeze({ kind: 'hub_rolling_retention', policy: 'hub-retention-v1',
  sections: ['sports', 'science', 'health', 'gaming', 'technology', 'entertainment', 'business'], path: 'newsdata/hub_retained_latest.json', origin: 'github_rss_hub' });
// Headlines of Tamil publishers, read only by people who want them.
const TAMIL = Object.freeze({ kind: 'tamil_rolling_retention', policy: 'tamil-retention-v1',
  sections: ['tamil-news'], path: 'newsdata/tamil_retained_latest.json', origin: 'github_rss_tamil' });
const LOW = new Set(['low', 'unknown', 'fallback']);
const SOURCE_BAD = new Set(['missing', 'invalid', 'fetch_time_fallback', 'fetchedat', 'unknown']);
const BLOCKED = new Set(['withdrawn', 'retracted', 'removed', 'cancelled', 'canceled']);
const FUTURE = 5 * 60 * 1000;

function ms(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return number < 10_000_000_000 ? number * 1000 : number;
}

function validHttp(value) {
  try {
    const url = new URL(String(value || ''));
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

function storyEligible(item, now, generated, sections) {
  if (!item || !sections.includes(item.buzzSection) || !validHttp(item.url || item.link)) return false;
  if (!String(item.title || '').trim() || item.suppressionReason || item.withdrawnAt || BLOCKED.has(String(item.status || '').toLowerCase())) return false;
  const published = ms(item.publishedAt);
  const deadline = ms(item.retention?.displayUntil);
  if (!published || published > now + FUTURE || !deadline || now >= deadline) return false;
  if (now - published > (item.buzzSection === 'social' ? MAX_SOCIAL_AGE_MS : MAX_STORY_AGE_MS)) return false;
  if (LOW.has(String(item.timestampConfidence || '').toLowerCase())) return false;
  if (SOURCE_BAD.has(String(item.publishedAtSource || '').toLowerCase())) return false;
  const firstSeen = ms(item.firstSeenAt);
  const verified = ms(item.lastVerifiedAt);
  if (!firstSeen || !verified || firstSeen > verified || verified > now + FUTURE
    || verified > generated + FUTURE) return false;
  const cap = item.buzzSection === 'social' ? MAX_SOCIAL_AGE_MS : MAX_STORY_AGE_MS;
  const expected = Math.min(published + cap,
    Math.max(published + 36 * H, verified + 36 * H),
    ms(item.expiryAt) || Infinity);
  return deadline === expected && ms(item.retention?.freshUntil) === published + 36 * H;
}

export function qualifyBuzzRetainedSnapshot(snapshot, now = Date.now(), spec = BUZZ) {
  if (!snapshot || snapshot.schemaVersion !== 1 || snapshot.kind !== spec.kind
    || snapshot.policyVersion !== spec.policy || !Array.isArray(snapshot.items)
    || snapshot.items.length > MAX_ITEMS || snapshot.maxItems !== MAX_ITEMS || snapshot.maxBytes !== MAX_BYTES) {
    return { ok: false, reason: 'unsupported_buzz_retention', sections: {}, items: [] };
  }
  const generated = ms(snapshot.generatedAt);
  if (!generated || generated > now + FUTURE) {
    return { ok: false, reason: 'invalid_buzz_retention_clock', sections: {}, items: [] };
  }
  // The publishing snapshot may become stale during an outage, but its
  // independently verified stories stay eligible until their own deadlines.
  const stale = now - generated > RETAINED_MAX_AGE_MS;
  const counts = Object.fromEntries(spec.sections.map(section => [section, []]));
  let invalid = 0;
  for (const item of snapshot.items) {
    if (!storyEligible(item, now, generated, spec.sections)) {
      invalid += 1;
      continue;
    }
    counts[item.buzzSection].push({
      ...item,
      _buzzRetained: true,
      _buzzRetentionSource: spec.origin,
    });
  }
  return { ok: Object.values(counts).some(rows => rows.length > 0),
    stale,
    reason: stale ? 'stale_buzz_retention_snapshot' : invalid ? 'some_retained_items_expired' : null,
    sections: counts, items: Object.values(counts).flat(), rejectedAtRuntime: invalid,
    source: snapshot.source || null, generatedAt: generated };
}

export function buzzRetentionUrl(path = BUZZ.path) {
  // Consume only the reviewed Pages release, not an unpinned main-branch blob.
  // The rolling publication workflow alone does not authorize a Pages deploy.
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base.slice(0, -1) : base}/${path}`;
}

async function readBuzzRetainedSnapshot({
  now = Date.now(), timeoutMs = BUZZ_RETAINED_TIMEOUT_MS,
  fetcher = globalThis.fetch, spec = BUZZ, url = buzzRetentionUrl(spec.path),
} = {}) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('buzz_retention_timeout'));
      controller.abort();
    }, timeoutMs);
  });
  const read = async () => {
    const response = await fetcher(url, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error(`buzz_retention_http_${response.status}`);
    // Bound response size before JSON.parse, including absent Content-Length.
    const contentLength = Number(response.headers?.get?.('content-length') || 0);
    if (contentLength > MAX_BYTES) throw new Error('buzz_retention_oversize');
    const body = await response.text();
    if (new TextEncoder().encode(body).length > MAX_BYTES) throw new Error('buzz_retention_oversize');
    const qualified = qualifyBuzzRetainedSnapshot(JSON.parse(body), now, spec);
    return { ...qualified, failed: !qualified.ok };
  };

  try {
    return await Promise.race([read(), deadline]);
  } catch (error) {
    return { ok: false, failed: true, reason: error?.message || 'buzz_retention_unavailable',
      sections: {}, items: [] };
  } finally {
    clearTimeout(timer);
  }
}


// Buzz and Following are consumers of the same published file. Join an active
// default request without extending eligibility or reusing completed failures.
const shared = new Map();
function loadShared(spec) {
  const version = publicationFingerprint([spec.path]);
  const active = shared.get(spec);
  if (active && active.version === version) return active.task;
  const remote = sharedPublicationUrl(spec.path);
  const read = remote ? newestPublication([remote, buzzRetentionUrl(spec.path)], async url => {
    const value = await readBuzzRetainedSnapshot({ url, spec });
    return value.ok ? value : null;
  }, value => value.generatedAt).then(result => result?.value ?? { ok: false, failed: true, reason: 'buzz_retention_unavailable', sections: {}, items: [] })
    : readBuzzRetainedSnapshot({ spec });
  const task = read.finally(() => { if (shared.get(spec)?.task === task) shared.delete(spec); });
  shared.set(spec, { version, task });
  return task;
}
export function loadBuzzRetainedSnapshot(options) {
  return options !== undefined ? readBuzzRetainedSnapshot(options) : loadShared(BUZZ);
}
/** Sports, science, health, gaming and extra publishers for the Hub. */
export function loadHubRetainedSnapshot(options) {
  return options !== undefined ? readBuzzRetainedSnapshot({ ...options, spec: HUB }) : loadShared(HUB);
}
export function loadTamilRetainedSnapshot(options) {
  return options !== undefined ? readBuzzRetainedSnapshot({ ...options, spec: TAMIL }) : loadShared(TAMIL);
}
