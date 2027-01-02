// Keeps one Planner plan for each signed-in person. Whose plan it is comes only
// from Netlify's sign-in service, which is asked about the pass on every
// request. Nothing in the request body can name an account. Nothing is logged.
const MAX_DATA = 1_000_000;
const FORMAT = 'newsnweather-planner';
// The two addresses the app is published at. PLAN_SITES adds others.
const KNOWN_SITES = ['https://reallakshman19.github.io', 'https://reallakshman-web.github.io'];
const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
const PREFLIGHT = { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' };
// The app acts on the code, never on a bare status: a paused site also answers 404.
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const refuse = (status, code) => reply(status, { code });

const isAccountId = value => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const isVersion = value => typeof value === 'string' && /^[\x21-\x7e]{1,200}$/.test(value);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
// Only the outline is checked here. The app cleans every item again when it reads the plan.
const isPlan = data => isObject(data) && data.format === FORMAT && Number.isInteger(data.version) && isObject(data.plan)
  && Object.values(data.plan).every(Array.isArray) && Array.isArray(data.dismissed);
const keyOf = id => `plan/${id.toLowerCase()}`;

export const readSites = added => [...new Set([...KNOWN_SITES, ...String(added || '').split(',').map(site => site.trim().replace(/\/+$/, '')).filter(Boolean)])];

/** Ask Netlify Identity who a pass belongs to. It checks the signature and the end time, and no longer knows deleted people. */
export const askIdentity = (identityUrl, fetcher = fetch) => async pass => {
  if (!identityUrl) throw new Error('Identity is not switched on');
  const response = await fetcher(`${identityUrl}/user`, { headers: { Authorization: `Bearer ${pass}` }, signal: AbortSignal.timeout(8000) });
  if (response.ok) return response.json();
  if (response.status >= 400 && response.status < 500 && response.status !== 429) return null;
  throw new Error('Identity is not answering');
};

export async function servePlannerAccount(request, { store, whoIs, removeUser, sites = readSites(), maxAccounts = 150 }) {
  const origin = request.headers.get('origin');
  const known = sites.includes(origin);
  const response = known && request.method === 'OPTIONS' ? new Response(null, { status: 204, headers: { ...PREFLIGHT, Vary: 'Origin' } })
    : await answer(request, { store, whoIs, removeUser, maxAccounts, known });
  if (known) response.headers.set('Access-Control-Allow-Origin', origin);
  return response;
}

async function answer(request, { store, whoIs, removeUser, maxAccounts, known }) {
  if (request.method !== 'POST') return refuse(405, 'post_only');
  if (!known) return refuse(403, 'refused');
  const pass = /^Bearer ([\w.~+/=-]{1,4000})$/.exec(request.headers.get('authorization') || '')?.[1];
  if (!pass) return refuse(401, 'signin');
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return refuse(415, 'json_only');
  const text = await request.text();
  if (text.length > MAX_DATA + 1000) return refuse(413, 'large');
  let body;
  try { body = JSON.parse(text); } catch { return refuse(400, 'invalid'); }
  const { action, version, data } = body || {};
  if (version !== undefined && !isVersion(version)) return refuse(400, 'invalid');
  try {
    const user = await whoIs(pass);
    // An address that was never confirmed may belong to someone else.
    if (!isAccountId(user?.id) || !user.confirmed_at) return refuse(401, 'signin');
    const key = keyOf(user.id);
    if (action === 'read') {
      const found = await store.getWithMetadata(key, { type: 'json' });
      if (!found) return refuse(404, 'missing');
      return reply(200, found.etag === version ? { version } : { version: found.etag, data: found.data });
    }
    if (action === 'delete') {
      await store.delete(key);
      await removeUser(user.id);
      // Another phone may have sent its copy in between.
      await store.delete(key);
      return reply(200, { deleted: true });
    }
    if (action !== 'write' || !isPlan(data)) return refuse(400, 'invalid');
    // Every write names the version it is based on, so a newer copy is never overwritten unseen.
    if (version) return saved(await store.setJSON(key, data, { onlyIfMatch: version }));
    if ((await store.list({ prefix: 'plan/' })).blobs.length >= maxAccounts) return refuse(507, 'full');
    return saved(await store.setJSON(key, data, { onlyIfNew: true }));
  } catch { return refuse(503, 'busy'); }
}

const saved = ({ modified, etag }) => (modified ? reply(200, { version: etag }) : refuse(409, 'conflict'));
