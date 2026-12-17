// Review only. This is a presentation overlay, not a publisher or Planner migration.
const schema = 'upahead-event-review/v1';
const roles = new Set(['attendee', 'employer', 'candidate']);
const kinds = new Set(['ticket', 'waitlist', 'listing']);
const scopeKeys = ['title', 'city', 'venue', 'eventStartAt', 'eventEndAt', 'sessionId'];
const maxSessions = 50;
const maxMembers = 20;
const maxBytes = 200_000;

function acceptedUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url.href : null;
  } catch { return null; }
}

export function eventSessionPreviewRequested(location) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(location?.hostname)
    && new URLSearchParams(location.search).get('upAheadSessions') === 'preview';
}

export async function loadEventSessionPreview({ signal } = {}) {
  const response = await fetch('./__review/upahead-event-sessions.json', {
    signal,
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok) return null;
  const bytes = await response.text();
  if (bytes.length > maxBytes) return null;
  const document = JSON.parse(bytes);
  return document?.schemaVersion === schema ? document : null;
}

function observedMatch(item, proof) {
  return item?.category === 'events' && proof?.observedScope
    && acceptedUrl(item.link || item.url) === acceptedUrl(proof.listing)
    && acceptedUrl(proof.listing)
    && scopeKeys.every(key => (item[key] ?? null) === (proof.observedScope[key] ?? null));
}

export function applyEventSessionPreview(items, { document, snapshotClock, now }) {
  if (document?.schemaVersion !== schema || document.fetchedAt !== snapshotClock
    || !Number.isSafeInteger(snapshotClock) || !/^[a-f0-9]{64}$/.test(document.sourceSha256)
    || !Array.isArray(document.sessions) || document.sessions.length > maxSessions) return items;
  const entries = new Map();
  for (const row of items) {
    const matches = entries.get(row.id) || [];
    matches.push(row);
    entries.set(row.id, matches);
  }
  const claims = new Map();
  const cardClaims = new Map();
  for (const session of document.sessions) {
    if (session?.id) cardClaims.set(session.id, 1 + (cardClaims.get(session.id) || 0));
    if (!Array.isArray(session?.sources) || session.sources.length > maxMembers) continue;
    for (const source of session.sources) {
      if (!source?.id) continue;
      claims.set(source.id, 1 + (claims.get(source.id) || 0));
    }
  }
  const patches = new Map();
  for (const session of document.sessions) {
    if (cardClaims.get(session?.id) !== 1 || !/^occ:v2:[a-f0-9]{32}$/.test(session.id)
      || typeof session.title !== 'string' || !session.title.trim()
      || !Number.isSafeInteger(session.startAt) || session.startAt <= 0
      || (session.endAt != null && (!Number.isSafeInteger(session.endAt) || session.endAt <= session.startAt))
      || !Array.isArray(session.sources) || session.sources.length < 2 || session.sources.length > maxMembers
      || !Array.isArray(session.registrationOptions) || !session.registrationOptions.length
      || session.registrationOptions.length > maxMembers) continue;
    const validSources = session.sources.every(proof => proof?.id && claims.get(proof.id) === 1
      && entries.get(proof.id)?.length === 1 && observedMatch(entries.get(proof.id)[0], proof));
    if (!validSources) continue;
    const used = new Set();
    const options = session.registrationOptions.map(option => {
      const url = acceptedUrl(option?.url);
      const label = option?.label;
      const key = JSON.stringify([option?.role, option?.kind, url]);
      if (!url || typeof label !== 'string' || !label.trim() || !roles.has(option.role)
        || !kinds.has(option.kind) || used.has(key)) return null;
      used.add(key);
      return { role: option.role, kind: option.kind, label, url };
    });
    if (!options.every(Boolean)) continue;
    const replacement = {
      id: session.id,
      title: session.title,
      startAt: session.startAt,
      endAt: session.endAt ?? null,
      venue: typeof session.venue === 'string' ? session.venue : null,
      timingNote: typeof session.timingNote === 'string' ? session.timingNote : '',
      options,
      sources: session.sources.map(({id, listing, observedScope}) => ({ id, listing, title: observedScope.title })),
    };
    for (const proof of session.sources) patches.set(proof.id, replacement);
  }

  if (!patches.size) return items;
  const shown = new Set();
  return items.flatMap(item => {
    const session = patches.get(item.id);
    if (!session) return [item];
    if (shown.has(session.id)) return [];
    shown.add(session.id);
    if (session.endAt && now >= session.endAt) return [];
    const { city, category, eventDateKey, locationCanonical, date, releaseDate } = item;
    return [{
      id: session.id,
      occurrenceKey: `review:${session.id}`,
      category, city, eventDateKey, locationCanonical, date, releaseDate,
      title: session.title,
      description: session.venue || city || '',
      eventStartAt: session.startAt,
      eventEndAt: session.endAt,
      datePrecision: 'time',
      plannerEligible: false,
      eventSessionPreview: session,
      // Keep original keys out of the display-only object; the source trace
      // above is for review, not a redirect or a Planner identity.
    }];
  });
}
