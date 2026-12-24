// Keeps one scrambled copy of each shared Planner plan. It never sees the plan
// or its code, only an address derived from the code. Nothing is logged.
const MAX_DATA = 500_000;
const DEFAULT_SITES = 'https://reallakshman19.github.io';
const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
const PREFLIGHT = { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
// The app acts on the code, never on a bare status: a paused site also answers 404.
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const refuse = (status, code, more) => reply(status, { code, ...more });

const isAddress = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
const isVersion = value => typeof value === 'string' && /^[\x21-\x7e]{1,200}$/.test(value);
const isData = value => typeof value === 'string' && value.length <= MAX_DATA && /^[\w-]+$/.test(value);

/** Sites whose pages may use this service, separated by commas. */
export const readSites = (value, fallback = DEFAULT_SITES) => String(value || fallback).split(',').map(site => site.trim().replace(/\/+$/, '')).filter(Boolean);

export async function serveSharedPlan(request, { store, sites = readSites(), maxPlans = 50 }) {
  const origin = request.headers.get('origin');
  const known = sites.includes(origin);
  const response = known && request.method === 'OPTIONS' ? new Response(null, { status: 204, headers: { ...PREFLIGHT, Vary: 'Origin' } })
    : await answer(request, { store, maxPlans, known });
  if (known) response.headers.set('Access-Control-Allow-Origin', origin);
  return response;
}

async function answer(request, { store, maxPlans, known }) {
  if (request.method !== 'POST') return refuse(405, 'post_only');
  if (!known) return refuse(403, 'refused');
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return refuse(415, 'json_only');
  let body;
  try { body = JSON.parse(await request.text()); } catch { return refuse(400, 'invalid'); }
  const { action, address, version, data, mark } = body || {};
  if (!isAddress(address) || (version !== undefined && !isVersion(version))) return refuse(400, 'invalid');
  try {
    if (action === 'read') {
      const found = await store.getWithMetadata(address, { type: 'json' });
      if (!found) return refuse(404, 'missing');
      if (found.data.closed) return refuse(410, 'closed', { mark: found.data.closed });
      return reply(200, found.etag === version ? { version } : { version: found.etag, data: found.data.data });
    }
    // The mark lets the phone that closed a plan recognise its own action if the answer was lost.
    if (action === 'close') return version && isAddress(mark) ? saved(await store.setJSON(address, { closed: mark }, { onlyIfMatch: version })) : refuse(400, 'invalid');
    if (action !== 'write') return refuse(400, 'invalid');
    if (typeof data === 'string' && data.length > MAX_DATA) return refuse(413, 'large');
    if (!isData(data)) return refuse(400, 'invalid');
    // Every write names the version it is based on, so a newer copy is never overwritten unseen.
    if (version) return saved(await store.setJSON(address, { data }, { onlyIfMatch: version }));
    if ((await store.list()).blobs.length >= maxPlans) return refuse(507, 'full');
    return saved(await store.setJSON(address, { data }, { onlyIfNew: true }));
  } catch { return refuse(503, 'busy'); }
}

const saved = ({ modified, etag }) => (modified ? reply(200, { version: etag }) : refuse(409, 'conflict'));
