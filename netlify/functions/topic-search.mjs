// Searches Google News for one followed topic. The address is fixed, topic
// words arrive in the request body so they stay out of URLs, and nothing is
// logged or stored here.
import { buildTopicQuery } from '../../src/utils/topicQueryBuilder.js';

const MAX_REQUEST = 2_000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_ITEMS = 100;
const EDITIONS = new Set(['IN', 'OM', 'LK', 'AE', 'US', 'GB', 'SG', 'AU']);
// Google News has no English edition for these and redirects to its US one.
const NO_EDITION = new Set(['OM', 'LK', 'AE']);
const LANGUAGES = new Set(['en', 'ta', 'hi']);
const TYPES = new Set(['', 'person', 'team', 'company', 'place', 'story']);
const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: HEADERS });
// A browser sets Origin itself; a page cannot change it.
const PREFLIGHT = { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };

const clean = (value, max) => String(value).normalize('NFKC').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const terms = value => (Array.isArray(value) ? value : []).slice(0, 8).filter(term => typeof term === 'string').map(term => clean(term, 60)).filter(Boolean);

export function readSearchRequest(body) {
  const query = typeof body?.query === 'string' ? clean(body.query, 140) : '';
  const hours = /^(\d{1,3})(h|d)$/.exec(String(body?.timeRange || '7d'));
  if (query.length < 2 || !hours || Number(hours[1]) === 0 || (hours[2] === 'd' && Number(hours[1]) > 30)) return null;
  const { country = 'IN', lang = 'en', type = '' } = body;
  if (!EDITIONS.has(country) || !LANGUAGES.has(lang) || !TYPES.has(type)) return null;
  return { query, options: { country: lang !== 'en' ? 'IN' : NO_EDITION.has(country) ? 'US' : country, lang, type, timeRange: hours[0], includeTerms: terms(body.includeTerms), excludeTerms: terms(body.excludeTerms) } };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = value => value.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1').replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{2,5}));/gi, (whole, dec, hex, name) => {
  if (name) return ENTITIES[name.toLowerCase()] ?? whole;
  const code = parseInt(dec || hex, dec ? 10 : 16);
  return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
});
const field = (item, name) => decode((new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(item)?.[1] || '').trim());

export function parseSearchFeed(xml, now = Date.now()) {
  if (!/<rss[\s>]/.test(xml.slice(0, 600))) return null;
  return xml.split('<item>').slice(1, MAX_ITEMS + 1).flatMap(item => {
    const source = field(item, 'source');
    const ending = ` - ${source}`;
    const raw = field(item, 'title').replace(/\s+/g, ' ');
    const title = source && raw.endsWith(ending) ? raw.slice(0, -ending.length) : raw;
    const url = field(item, 'link');
    const publishedAt = Date.parse(field(item, 'pubDate'));
    if (!title || !source || !url.startsWith('https://news.google.com/') || !(publishedAt > 0) || publishedAt > now) return [];
    return [{ title, url, source, publishedAt, publishedAtSource: 'pubDate' }];
  });
}

async function readLimited(stream, limit) {
  const reader = stream.getReader();
  const chunks = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new TextDecoder().decode(Buffer.concat(chunks));
    bytes += value.byteLength;
    if (bytes > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
}

/** `origins`: other sites whose pages may search here, such as this app on GitHub Pages. */
export async function serveTopicSearch(request, { origins = [], ...options } = {}) {
  const origin = request.headers.get('origin');
  const partner = origins.includes(origin);
  const response = partner && request.method === 'OPTIONS'
    ? new Response(null, { status: 204, headers: PREFLIGHT })
    : await search(request, partner, options);
  if (origins.length) response.headers.set('Vary', 'Origin');
  if (partner) response.headers.set('Access-Control-Allow-Origin', origin);
  return response;
}

async function search(request, partner, { fetcher = fetch, now = Date.now() }) {
  if (request.method !== 'POST') return reply(405, { code: 'method_not_allowed' });
  // For this app's own pages only, so others cannot use it as a relay.
  if (!partner && request.headers.get('sec-fetch-site') !== 'same-origin') return reply(403, { code: 'same_site_only' });
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return reply(415, { code: 'json_only' });
  let wanted = null;
  try {
    const text = request.body ? await readLimited(request.body, MAX_REQUEST) : null;
    wanted = text && readSearchRequest(JSON.parse(text));
  } catch { /* handled below */ }
  if (!wanted) return reply(400, { code: 'invalid_topic' });
  try {
    const response = await fetcher(buildTopicQuery(wanted.query, wanted.options), {
      redirect: 'error', signal: AbortSignal.timeout(6_000), headers: { Accept: 'application/rss+xml' },
    });
    if (!response.ok || !response.body) return reply(response.status === 429 ? 503 : 502, { code: 'search_unavailable' });
    const items = parseSearchFeed(await readLimited(response.body, MAX_BYTES) || '', now);
    return items ? reply(200, { items, fetchedAt: now }) : reply(502, { code: 'search_invalid' });
  } catch { return reply(502, { code: 'search_unavailable' }); }
}

export default request => serveTopicSearch(request);
