import { upAheadOccurrenceKey } from './upAheadLifecycle.js';

// Recognise only the observed Google News article-envelope shape. The first
// opaque article token identifies a source record, not an event or a session.
// Do not redirect, reinterpret arbitrary protobuf fields, or guess a publisher URL.
function googleArticleToken(value) {
  if (typeof value !== 'string' || value.length > 17000) return null;
  try {
    const url = new URL(value);
    if (url.origin !== 'https://news.google.com' || url.username || url.password || url.hash ||
        [...url.searchParams].some(([k, v]) => k !== 'oc' || v !== '5') ||
        url.searchParams.getAll('oc').length > 1) return null;
    const encoded = /^\/rss\/articles\/([A-Za-z0-9_-]+)$/.exec(url.pathname)?.[1];
    if (!encoded || encoded.length % 4 === 1) return null;
    const raw = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    const body = Uint8Array.from(raw, c => c.charCodeAt(0));
    if (body[0] !== 8 || body[1] !== 19 || body[2] !== 34) return null;
    let at = 3;
    function readToken() {
      let length = 0;
      let done = false;
      for (let shift = 0; shift <= 14 && at < body.length; shift += 7) {
        const byte = body[at++];
        length += (byte & 127) * 2 ** shift;
        if (byte < 128) { done = true; break; }
      }
      if (!done || length < 16 || length > 4096 || at + length > body.length) return null;
      const token = raw.slice(at, at + length);
      at += length;
      return /^AU_yqL[A-Za-z0-9_-]+$/.test(token) ? token : null;
    }
    const primary = readToken();
    if (!primary) return null;
    if (at === body.length) return primary;
    // The only permitted extra is one opaque alternate article encoding
    // (observed as field 26); it never contributes to the source key.
    if (body[at++] !== 210 || body[at++] !== 1 || !readToken() || at !== body.length) return null;
    return primary;
  } catch {
    return null;
  }
}

const transport = new Set(['id','rawSourceId','canonicalId','hiddenKey','link','url',
  'firstSeenAt','firstVisibleAt','observedAt','upAheadIds','sourceCopyRecords']);

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.keys(value).sort().map(k => [k, ordered(value[k])]),
  );
  return value;
}

function sourceCopyKey(row) {
  if (row?.sourceGroup !== 'google_news' || !row.source || !row.title || !row.publishedAt ||
      row.sessionId || row.occurrenceId || row.revisionOf) return null;
  const token = googleArticleToken(row.link || row.url);
  if (!token || (row.link && row.url && googleArticleToken(row.url) !== token)) return null;
  const { occurrenceKey, ...unkeyed } = row;
  // A persisted non-generated occurrence key is not merely a transport field.
  if (occurrenceKey && occurrenceKey !== upAheadOccurrenceKey(unkeyed)) return null;
  const semantic = Object.fromEntries(Object.entries(unkeyed).filter(([k]) => !transport.has(k)));
  return JSON.stringify([token, ordered(semantic)]);
}

const sourceRecord = row => ({
  id: row.id || row.canonicalId || null,
  url: row.link || row.url,
  observedAt: row.observedAt ?? null,
  firstSeenAt: row.firstSeenAt ?? row.firstVisibleAt ?? null,
});
const age = row => {
  const raw = row.firstSeenAt ?? row.firstVisibleAt ?? row.observedAt;
  const t = typeof raw === 'number' ? raw : Date.parse(raw);
  return Number.isFinite(t) ? t : Number.MAX_SAFE_INTEGER;
};

// Display-only. Keep every observation in the snapshot and Planner unchanged.
export function collapseUpAheadSourceCopies(rows = []) {
  const groups = new Map();
  const keys = rows.map(row => {
    const key = sourceCopyKey(row);
    if (key) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    return key;
  });
  const seen = new Set(), out = [];
  for (const [i, row] of rows.entries()) {
    const key = keys[i], group = key && groups.get(key);
    if (!group || group.length < 2) { out.push(row); continue; }
    if (seen.has(key)) continue;
    seen.add(key);
    const sorted = group.slice().sort((a, b) => age(a) - age(b) ||
      String(a.id ?? a.link ?? a.url).localeCompare(String(b.id ?? b.link ?? b.url)));
    const witnesses = sorted.map(sourceRecord);
    const distinct = [...new Map(witnesses.map(w => [JSON.stringify([w.id,w.url]), w])).values()];
    out.push({ ...sorted[0], sourceCopyRecords: distinct });
  }
  return out;
}

// For a display disclosure, never trust inherited metadata as link authority.
export function verifiedSourceCopyLinks(row) {
  const key = googleArticleToken(row?.link || row?.url);
  if (!key || !Array.isArray(row.sourceCopyRecords)) return [];
  return [...new Set(row.sourceCopyRecords.map(w => w?.url).filter(u => googleArticleToken(u) === key))];
}
