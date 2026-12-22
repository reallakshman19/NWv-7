/**
 * Market headlines. Every story shows its publisher and time and opens the
 * publisher's own page. Nothing but the headline, link and time is kept.
 */
import { IST_OFFSET_MS } from '../refresh/nseClock.js';
import { validateEconomyNews, ECONOMY_NEWS_ASSET } from '../../market/contracts/economyNews.js';
import { getJson, getOwnJson } from './http.js';
import { stockWords } from './nseNames.js';

const HOUR = 3_600_000;
const KEEP_HOURS = 72;
const KEEP_PER_FEED = 40;

const PUBLISHERS = Object.freeze({
  'business-standard.com': 'Business Standard', 'thehindu.com': 'The Hindu', 'thehindubusinessline.com': 'BusinessLine',
  'ndtvprofit.com': 'NDTV Profit', 'livemint.com': 'Mint', 'rbi.org.in': 'RBI', 'sebi.gov.in': 'SEBI',
  'pib.gov.in': 'PIB', 'bbc.co.uk': 'BBC', 'bbc.com': 'BBC', 'financialexpress.com': 'Financial Express',
  'reuters.com': 'Reuters', 'moneycontrol.com': 'Moneycontrol', 'economictimes.indiatimes.com': 'Economic Times',
});
const OFFICIAL_HOSTS = ['rbi.org.in', 'sebi.gov.in', 'pib.gov.in'];
/** Their own rules forbid showing their feed on another site. */
const LEFT_OUT = ['cnbctv18.com', 'economictimes.indiatimes.com', 'moneycontrol.com'];

const hostMatch = (host, list) => list.find(name => host === name || host.endsWith('.' + name));

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = text => text
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Math.min(0x10ffff, Number(code))))
  .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Math.min(0x10ffff, parseInt(code, 16))))
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name) => ENTITIES[name]);

/** Plain text only. Decoded twice because some feeds escape their markup. */
export function cleanTitle(raw) {
  const text = decode(decode(String(raw ?? ''))).replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, ' '); // eslint-disable-line no-control-regex
  return text.replace(/\s+/g, ' ').trim().slice(0, 240);
}

const TOPIC_WORDS = Object.freeze({
  markets: /\b(stocks?|shares?|sensex|nifty|markets?|ipos?|smallcap|midcap|small-cap|mid-cap|bulls?|bears?|f&o|futures|options|rally|dividends?|buybacks?|q[1-4]|results|earnings|listing|brokerages?|fiis?|diis?|investors?|bonds?|yields?)\b/i,
  economy: /\b(rbi|repo|inflation|cpi|wpi|gdp|gst|budget|econom(?:y|ic)|fiscal|deficit|exports?|imports?|trade|tariffs?|rupee|forex|jobs|employment|unemployment|monetary|interest rates?|fed|federal reserve|ecb|tax(?:es)?|labour force|industrial production)\b/i,
  gold: /\b(gold|silver|platinum|bullion|crude|oil|brent|opec|natural gas|copper|commodit(?:y|ies))\b/i,
  funds: /\b(mutual funds?|sips?|nav|nfos?|amfi|etfs?|fund houses?|elss|flexi[- ]cap|index funds?)\b/i,
});
const OFF_TOPIC_PATH = /\/(entertainment|sports?|cricket|lifestyle|life-style|bollywood|movies|astrology|horoscope|education|health|travel|food|web-stories|photos?|videos?|elections?|technology\/gadgets)(\/|$)/i;
const OFF_TOPIC_WORDS = /\b(bigg boss|bollywood|cricket|ipl|horoscope|box office|web series|trailer|seiz(?:ed|es|ure)|smuggl\w*|narcotics?|heroin|cocaine|contraband|arrest(?:ed|s)?)\b/i;

export function topicsOf({ title, url, official }) {
  const topics = Object.keys(TOPIC_WORDS).filter(name => TOPIC_WORDS[name].test(title));
  if (/\/markets?\//i.test(url) && !topics.includes('markets')) topics.push('markets');
  if (/\/economy\//i.test(url) && !topics.includes('economy')) topics.push('economy');
  if (official) topics.push('official');
  return topics;
}
export const isOffTopic = ({ title, url }) => OFF_TOPIC_WORDS.test(title) || OFF_TOPIC_PATH.test(new URL(url).pathname);

function story(rawTitle, rawUrl, at, now, publisher) {
  const title = cleanTitle(rawTitle);
  let url;
  try { url = new URL(String(rawUrl)); } catch { return null; }
  if (!title || url.protocol !== 'https:' || !Number.isFinite(at) || at > now + HOUR || at < now - KEEP_HOURS * HOUR) return null;
  if (hostMatch(url.hostname, LEFT_OUT)) return null;
  const known = hostMatch(url.hostname, Object.keys(PUBLISHERS));
  return {
    title, url: url.href, at, publisher: known ? PUBLISHERS[known] : publisher || url.hostname.replace(/^www\./, ''),
    ...(hostMatch(url.hostname, OFFICIAL_HOSTS) ? { official: true } : {}),
  };
}

const merge = (held, rows, now) => {
  // A feed that sends only old stories has stopped, even if older ones are still held.
  if (!rows.length) throw new Error('sent no recent stories');
  const byUrl = new Map();
  for (const row of [...(held?.items ?? []), ...rows]) if (row && row.at >= now - KEEP_HOURS * HOUR) byUrl.set(row.url, row);
  return { items: [...byUrl.values()].sort((a, b) => b.at - a.at).slice(0, KEEP_PER_FEED) };
};

/**
 * Browsers cannot read most publishers' feeds directly, so a public converter
 * reads them for us. Feedr reads the feed when asked. rss2json may be 3 hours
 * behind. Both give UTC, but RBI's feed has no zone and is in India time.
 */
const readRows = (rows, now, held, india) => merge(held, rows
  .map(([title, link, at]) => story(title, link, at - (india ? IST_OFFSET_MS : 0), now)).filter(Boolean), now);

export function parseFeedr(payload, { now, held = null, india = false } = {}) {
  const entries = payload?.responseData?.feed?.entries;
  if (payload?.responseStatus !== 200 || !Array.isArray(entries)) throw new Error(String(payload?.responseDetails || 'sent an unexpected reply').slice(0, 120));
  return readRows(entries.map(item => [item?.title, item?.link, Date.parse(item?.publishedDate)]), now, held, india);
}

export function parseConvertedFeed(payload, { now, held = null, india = false } = {}) {
  if (payload?.status !== 'ok' || !Array.isArray(payload.items)) throw new Error(String(payload?.message || 'sent an unexpected reply').slice(0, 120));
  return readRows(payload.items.map(item => {
    const time = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(item?.pubDate ?? '');
    return [item?.title, item?.link, time ? Date.parse(`${time[1]}T${time[2]}Z`) : NaN];
  }), now, held, india);
}

export function parseSections(payload, { now, held = null } = {}) {
  const rows = payload?.sections?.business;
  if (!Array.isArray(rows)) throw new Error('has no business section');
  return merge(held, rows.map(row => story(row?.title, row?.url || row?.link, Number(row?.publishedAt), now, row?.source)).filter(Boolean), now);
}

export function parseOfficial(payload, { now } = {}) {
  const problems = validateEconomyNews(payload, now);
  if (problems.length) throw new Error('official file failed its checks');
  return {
    items: payload.items.map(row => ({
      title: cleanTitle(row.headline), url: row.url, day: row.publishedOn, at: Date.parse(row.publishedOn + 'T00:00:00Z') - IST_OFFSET_MS,
      publisher: row.ministry.includes('Statistics') ? 'Statistics Ministry' : 'Finance Ministry', official: true,
    })).sort((a, b) => b.at - a.at),
  };
}

export const FEEDS = Object.freeze({
  pulse: { label: 'Pulse by Zerodha', url: 'https://pulse.zerodha.com/feed.php' },
  mint: { label: 'Mint', url: 'https://www.livemint.com/rss/markets' },
  line: { label: 'BusinessLine', url: 'https://www.thehindubusinessline.com/markets/feeder/default.rss' },
  rbi: { label: 'RBI', url: 'https://www.rbi.org.in/pressreleases_rss.xml', india: true },
});

export const feedSources = name => {
  const { label, url, india } = FEEDS[name], id = 'news-' + name, feed = encodeURIComponent(url);
  return [
    { id, label, provider: 'feedr', load: async ({ signal, now, held }) =>
      parseFeedr(await getJson(id, `https://www.feedrapp.info/api/?num=30&q=${feed}`, signal), { now, held, india }) },
    { id: id + '-2', label: label + ', second route', provider: 'rss2json', load: async ({ signal, now, held }) =>
      parseConvertedFeed(await getJson(id, `https://api.rss2json.com/v1/api.json?rss_url=${feed}`, signal), { now, held, india }) },
  ];
};
export const sectionsSource = {
  id: 'newsnweather-market-news', label: "This app's Business page", timeoutMs: 15_000,
  load: async ({ signal, now, held }) => parseSections(await getOwnJson('newsdata/sections_latest.json', signal, 2 * 1024 * 1024), { now, held }),
};
export const officialSource = {
  id: 'pib-economy-news', label: 'Official releases',
  load: async ({ signal, now }) => parseOfficial(await getOwnJson('data/' + ECONOMY_NEWS_ASSET, signal), { now }),
};

const STOP = new Set('a an the of to in on for at by with from and or is are as be its it after over up down says today live amid may new vs how why what'.split(' '));
const words = title => new Set(title.toLowerCase().replace(/[^\p{L}\p{N}%.]+/gu, ' ').split(' ').filter(word => word.length > 1 && !STOP.has(word)));

/** Joins several feeds: newest first, one line per story, off-topic items counted but not shown. */
export function joinStories(feeds, now) {
  const all = new Map();
  let hidden = 0;
  for (const item of feeds.flatMap(feed => feed?.items ?? [])) {
    if (all.has(item.url)) continue;
    if (isOffTopic(item)) { hidden += 1; continue; }
    all.set(item.url, item);
  }
  const groups = [];
  for (const item of [...all.values()].filter(row => row.at <= now + HOUR).sort((a, b) => b.at - a.at)) {
    const mine = words(item.title);
    const match = groups.find(group => {
      // Two alike headlines from one outlet are two stories.
      if ([group, ...group.also].some(row => row.publisher === item.publisher)) return false;
      let shared = 0;
      for (const word of mine) if (group.words.has(word)) shared += 1;
      const smaller = Math.min(mine.size, group.words.size);
      return smaller >= 4 && shared / smaller >= 0.6;
    });
    if (match) match.also.push({ publisher: item.publisher, url: item.url });
    else groups.push({ ...item, topics: topicsOf(item), words: mine, also: [] });
  }
  for (const group of groups) delete group.words;
  return { stories: groups, hidden };
}

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Matches headlines that name a stock on the reader's list, or the house of one of their funds. */
export function mineMatcher(symbolKeys = [], fundNames = []) {
  const names = [
    ...symbolKeys.map(key => String(key).split(':').at(-1)).flatMap(symbol => [symbol, ...stockWords(symbol)]),
    ...fundNames.filter(Boolean).map(name => name.split(/\s+(?=(?:flexi|small|mid|large|multi|nifty|focused|value|elss|index|liquid|balanced|bluechip)\b)/i)[0]).filter(name => name.includes(' ')),
  ].filter(name => name.length > 1);
  if (!names.length) return () => false;
  // Short names such as LT or BEL must match in capitals.
  const short = names.filter(name => name.length <= 4), long = names.filter(name => name.length > 4);
  const test = (list, flags) => (list.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'u' + flags) : null);
  const patterns = [test(short, ''), test(long, 'i')].filter(Boolean);
  return title => patterns.some(pattern => pattern.test(title));
}
