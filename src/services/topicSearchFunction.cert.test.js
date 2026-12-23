// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { parseSearchFeed, serveTopicSearch } from '../../netlify/functions/topic-search.mjs';
import searchOnly, { PAGES_ORIGINS } from '../../netlify/search-only/functions/topic-search.mjs';
import { buildTopicQuery } from '../utils/topicQueryBuilder.js';
import { topicSearchUrl } from './followingSchedule.js';

const NOW = Date.parse('2026-12-22T10:00:00Z');
const item = (title, source, link = 'https://news.google.com/rss/articles/abc', date = 'Tue, 22 Dec 2026 08:00:00 GMT') =>
  `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate><source url="https://x.example">${source}</source></item>`;
const feed = (...items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>${items.join('')}</channel></rss>`;
const ask = (body, { headers = {}, method = 'POST', fetcher = vi.fn(async () => new Response(feed(item('Port opens - Desk', 'Desk')))) } = {}) =>
  serveTopicSearch(new Request('https://site.example/api/public/topic-search', { method, headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...headers },
    ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) }), { fetcher, now: NOW }).then(async response => ({ status: response.status, body: await response.json(), fetcher, cache: response.headers.get('cache-control') }));

describe('topic search function', () => {
  it('asks only Google News and returns dated, attributed reports', async () => {
    const result = await ask({ query: 'Rohit Sharma', type: 'person', excludeTerms: ['MS Dhoni'], includeTerms: ['Hitman'] });
    expect(result).toMatchObject({ status: 200, cache: 'no-store', body: { items: [{ title: 'Port opens', source: 'Desk', publishedAt: NOW - 2 * 3_600_000 }] } });
    const url = new URL(result.fetcher.mock.calls[0][0]);
    expect(url.host).toBe('news.google.com');
    expect(url.searchParams.get('q')).toBe('("Rohit Sharma" OR "Hitman") when:7d -"MS Dhoni"');
    expect(result.fetcher.mock.calls[0][1].redirect).toBe('error');
  });
  it('uses an edition Google offers', async () => {
    const edition = async body => new URL((await ask(body)).fetcher.mock.calls[0][0]).searchParams.get('ceid');
    expect(await edition({ query: 'Oman', country: 'OM' })).toBe('US:en');
    expect(await edition({ query: 'Chennai', country: 'IN' })).toBe('IN:en');
    expect(await edition({ query: 'தேர்தல்', country: 'OM', lang: 'ta' })).toBe('IN:ta');
    expect(buildTopicQuery('தேர்தல்', { lang: 'ta', country: 'IN' })).toContain('hl=ta&');
  });
  it('refuses other sites, other methods and malformed topics without searching', async () => {
    const fetcher = vi.fn();
    const status = async (body, more) => (await ask(body, { fetcher, ...more })).status;
    expect(await status({ query: 'Oman' }, { headers: { 'sec-fetch-site': 'cross-site' } })).toBe(403);
    expect(await status(null, { method: 'GET' })).toBe(405);
    expect(await status({ query: 'Oman' }, { headers: { 'content-type': 'text/plain' } })).toBe(415);
    for (const body of ['{', { query: 'x' }, { query: 5 }, { query: 'Oman', country: 'ZZ' }, { query: 'Oman', lang: 'xx' }, { query: 'Oman', timeRange: '90d' }, { query: 'Oman', type: 'other' }, { query: 'Oman', pad: 'x'.repeat(3000) }]) {
      expect(await status(body)).toBe(400);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('reports an outage, an oversized answer or a web page as unavailable', async () => {
    const status = async fetcher => (await ask({ query: 'Oman' }, { fetcher })).status;
    expect(await status(async () => { throw new Error('timeout'); })).toBe(502);
    expect(await status(async () => new Response('busy', { status: 429 }))).toBe(503);
    expect(await status(async () => new Response('<html>consent</html>'))).toBe(502);
    expect(await status(async () => new Response(`<rss>${'x'.repeat(4 * 1024 * 1024)}`))).toBe(502);
  });
  it('decodes text and drops future, undated and foreign-linked items', () => {
    const rows = parseSearchFeed(feed(item('A &amp; B&#39;s <![CDATA[x]]>', 'Desk &amp; Co'), item('Later - Desk', 'Desk', undefined, 'Wed, 23 Dec 2026 08:00:00 GMT'), item('No date - Desk', 'Desk', undefined, ''), item('Bad - Desk', 'Desk', 'javascript:alert(1)')), NOW);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: 'Desk & Co' });
    expect(rows[0].title).toMatch(/^A & B's/);
  });
});

describe('topic search for the GitHub Pages site', () => {
  const PAGES = PAGES_ORIGINS[0];
  const from = (origin, { method = 'POST', origins = PAGES_ORIGINS, fetcher = vi.fn(async () => new Response(feed(item('Port opens - Desk', 'Desk')))) } = {}) =>
    serveTopicSearch(new Request('https://search.example/api/public/topic-search', { method, headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site', ...(origin ? { origin } : {}) },
      ...(method === 'POST' ? { body: JSON.stringify({ query: 'Oman' }) } : {}) }), { fetcher, now: NOW, origins }).then(response => ({ status: response.status, allowed: response.headers.get('access-control-allow-origin'), methods: response.headers.get('access-control-allow-methods'), fetcher }));
  it('answers its pages, and the browser check that comes first', async () => {
    expect(await from(PAGES)).toMatchObject({ status: 200, allowed: PAGES });
    const check = await from(PAGES, { method: 'OPTIONS' });
    expect(check).toMatchObject({ status: 204, allowed: PAGES, methods: 'POST' });
    expect(check.fetcher).not.toHaveBeenCalled();
    // The page must be able to read a failure too, or it would look like a lost connection.
    expect(await from(PAGES, { fetcher: async () => new Response('busy', { status: 429 }) })).toMatchObject({ status: 503, allowed: PAGES });
  });
  it('refuses every other site without searching', async () => {
    for (const origin of ['', 'null', 'https://other.example', `${PAGES}.evil.example`, PAGES.replace('https', 'http')]) {
      const result = await from(origin);
      expect(result).toMatchObject({ status: 403, allowed: null });
      expect(result.fetcher).not.toHaveBeenCalled();
      expect((await from(origin, { method: 'OPTIONS' })).allowed).toBeNull();
    }
    // The full Netlify site keeps to itself.
    expect(await from(PAGES, { origins: [] })).toMatchObject({ status: 403, allowed: null });
    expect((await searchOnly(new Request('https://search.example/', { method: 'POST', headers: { origin: 'https://other.example' } }))).status).toBe(403);
  });
  it('uses the address given at build time only when it is a plain https one', () => {
    const at = url => topicSearchUrl({ VITE_TOPIC_SEARCH_URL: url });
    expect(topicSearchUrl({ VITE_STATIC_FRONTEND: 'true' })).toBe('/api/public/topic-search');
    expect(at(' https://search.example/api/public/topic-search ')).toBe('https://search.example/api/public/topic-search');
    for (const url of [undefined, '', 'search.example', 'http://search.example/x', 'https://a:b@search.example/x', 'https://search.example/x?key=1']) expect(at(url)).toBe('');
  });
});
