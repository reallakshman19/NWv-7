// Shared exact RSS parser and regional assembly, with platform-specific hashing drivers.
import {canonicalNewsUrl} from './newsStoryIdentity.js';
import {isTamilNaduStory,removeRegionalSectionOverlap} from './regionalSectionPolicy.js';
export const SECTIONS_LIVE_EVIDENCE_SCHEMA = 'nw-sections-live-evidence/v1';
export const LIVE_STORY_RETAIN_HOURS = 36;
export const LIVE_MAX_ITEMS_PER_FEED = 20;
export const LIVE_MAX_STORIES_PER_SECTION = 30;
export const LIVE_MAX_FEED_BYTES = 500_000;
export const LIVE_MAX_LANE_PAYLOAD_BYTES = 60_000;
export const LIVE_MAX_TITLE_CHARS = 400;
export const LIVE_MAX_SUMMARY_CHARS = 800;
export const LIVE_MAX_URL_CHARS = 2_048;
export const LIVE_MAX_PUBLISHED_AT_CHARS = 128;

const HOUR_MS = 60 * 60 * 1_000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1_000;
const SUPPRESS_PATTERNS = [
  /you won'?t believe/i,
  /\bviral\b/i,
  /\bshocking\b/i,
  /photo\s*gallery/i,
  /\brecap\b/i,
  /\bbreaks? the internet\b/i,
  /\bomg\b/i,
];
const SECTION_BACKFILL = Object.freeze({ trichy: 'tn', muscat: 'world' });

function text(value) {
  return String(value || '').trim();
}

function compactText(value, maxChars) {
  return text(value).replace(/\s+/g, ' ').slice(0, maxChars).trim();
}

function escapeXml(value) {
  return text(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXml(value) {
  return text(value)
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1')
    .replace(/&#(\d+);/g, (_, number) => String.fromCodePoint(Number(number)))
    .replace(/&#x([0-9a-f]+);/gi, (_, number) => String.fromCodePoint(parseInt(number, 16)))
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function stripMarkup(value) {
  return decodeXml(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function childText(block, names) {
  for (const name of names) {
    const local = escapeRegExp(name);
    const match = block.match(new RegExp(
      `<(?:[A-Za-z0-9_-]+:)?${local}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[A-Za-z0-9_-]+:)?${local}>`,
      'i',
    ));
    if (match) return decodeXml(match[1]);
  }
  return '';
}

function entryLink(block) {
  const atom = block.match(/<(?:[A-Za-z0-9_-]+:)?link\b[^>]*\bhref=["']([^"']+)["'][^>]*\/?\s*>/i);
  if (atom) return decodeXml(atom[1]);
  return stripMarkup(childText(block, ['link']));
}

function safeFeedImage(value, base) {
  if(!value)return '';
  try {
    const url=new URL(decodeXml(value),base);
    if(url.protocol!=='https:'||url.username||url.password||url.href.length>LIVE_MAX_URL_CHARS||/favicon|spacer|tracking.pixel|transparent.gif|\/logo[./_-]/i.test(url.pathname))return '';
    return url.href;
  } catch { return ''; }
}
function imagesFromEntry(block,base) {
  const candidates=[];
  const attributes=tag=>Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g)].map(m=>[m[1].toLowerCase(),m[3]]));
  for(const tag of block.match(/<(?:media:thumbnail|media:content|enclosure|link|nw:image)\b[^>]*>/gi)||[]){
    const a=attributes(tag),mime=(a.type||'').toLowerCase(),medium=(a.medium||'').toLowerCase(),name=tag.match(/^<([^\s>]+)/)[1].toLowerCase();
    if(mime&&!mime.startsWith('image/')||['audio','video','document'].includes(medium))continue;
    if(name==='link'&&a.rel!=='enclosure')continue;
    if((name==='enclosure'||name==='link')&&!mime.startsWith('image/')&&!/\.(jpg|jpeg|png|webp)([?#]|$)/i.test(a.url||a.href||''))continue;
    const value=safeFeedImage(a.url||a.href,base);if(value)candidates.push(value);
  }
  const description=childText(block,['description','summary','encoded','content']);
  const inline=description.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i);
  const value=safeFeedImage(inline?.[1],base);if(value)candidates.push(value);
  return [...new Set(candidates)].slice(0,3);
}
function listEntryBlocks(xmlText) {
  const blocks = [];
  const expression = /<(?:[A-Za-z0-9_-]+:)?(item|entry)\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z0-9_-]+:)?\1>/gi;
  let match;
  while ((match = expression.exec(xmlText)) !== null) blocks.push(match[2]);
  return blocks;
}

function legacyCanonicalUrl(value) {
  let url = text(value);
  if (!url) return '';
  url = url.replace(/#.*$/, '').replace(/\?.*$/, '').replace('/amp/', '/');
  const googleTarget = url.match(/^https:\/\/news\.google\.com\/.*?[?&]url=([^&]+)/i);
  if (googleTarget) {
    try { url = decodeURIComponent(googleTarget[1]); } catch { url = googleTarget[1]; }
  }
  return url.toLowerCase().replace(/\/$/, '');
}

function titleFingerprint(value) {
  return text(value).toLowerCase()
    .replace(/\b(live|latest|breaking|update|exclusive|watch|just in)\b/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function storyKey(item) {
  const urlKey = canonicalNewsUrl(item.url);
  const base = urlKey || [
    titleFingerprint(item.title),
    item.sourceGroup || '',
    String(item.publishedAt || '').slice(0, 10),
  ].join('|');
  return base;
}

function parseTimestamp(value) {
  const timestamp = Date.parse(text(value));
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function isSuppressed(title, summary) {
  const haystack = `${title} ${summary}`;
  return SUPPRESS_PATTERNS.some(pattern => pattern.test(haystack));
}

export function buildBoundedBrowserFeedXml(extraction, options = {}) {
  if (!extraction?.recognized) return '';
  const maxItems = Math.min(
    LIVE_MAX_ITEMS_PER_FEED,
    Math.max(1, Number(options.maxItems || LIVE_MAX_ITEMS_PER_FEED)),
  );
  const entries = Array.isArray(extraction.entries) ? extraction.entries.slice(0, maxItems) : [];
  const items = entries.map(entry => [
    '<item>',
    `<title>${escapeXml(compactText(entry?.title, LIVE_MAX_TITLE_CHARS))}</title>`,
    `<description>${escapeXml(compactText(entry?.summary, LIVE_MAX_SUMMARY_CHARS))}</description>`,
    `<link>${escapeXml(compactText(entry?.url, LIVE_MAX_URL_CHARS))}</link>`,
    `<pubDate>${escapeXml(compactText(entry?.publishedAt, LIVE_MAX_PUBLISHED_AT_CHARS))}</pubDate>`,
    entry?.imageUrl ? `<media:thumbnail url="${escapeXml(compactText(entry.imageUrl,LIVE_MAX_URL_CHARS))}"/>` : '',
    '</item>',
  ].join('')).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>${items}</channel></rss>`;
}

export function* parseLiveFeedSteps(xmlText, lane, nowMs, options = {}) {
  const maxItems = Math.max(1, Number(options.maxItems || LIVE_MAX_ITEMS_PER_FEED));
  const blocks = listEntryBlocks(String(xmlText || ''));
  if (blocks.length === 0 && !/<(?:rss|feed|rdf:RDF)\b/i.test(String(xmlText || ''))) {
    const error = new Error('Feed payload is not recognized RSS or Atom XML');
    error.code = 'FEED_XML_INVALID';
    throw error;
  }
  const diagnostics = {
    parsedEntries: blocks.length,
    staleRejected: 0,
    futureRejected: 0,
    malformedRejected: 0,
    suppressedRejected: 0,
    duplicatesRejected: 0,
  };
  const items = [];
  const seen = new Set();
  const cutoff = nowMs - LIVE_STORY_RETAIN_HOURS * HOUR_MS;
  for (let index = 0; index < blocks.length && items.length < maxItems; index += 1) {
    const block = blocks[index];
    const title = compactText(stripMarkup(childText(block, ['title'])), LIVE_MAX_TITLE_CHARS);
    const summary = compactText(stripMarkup(childText(block, ['description', 'summary', 'content', 'encoded'])), LIVE_MAX_SUMMARY_CHARS);
    const url = compactText(entryLink(block), LIVE_MAX_URL_CHARS);
    const publishedAt = parseTimestamp(childText(block, ['pubDate', 'published', 'updated', 'date']));
    if (!title || !url || !publishedAt) {
      diagnostics.malformedRejected += 1;
      continue;
    }
    if (publishedAt < cutoff) {
      diagnostics.staleRejected += 1;
      continue;
    }
    if (publishedAt > nowMs + MAX_FUTURE_SKEW_MS) {
      diagnostics.futureRejected += 1;
      continue;
    }
    if (isSuppressed(title, summary)) {
      diagnostics.suppressedRejected += 1;
      continue;
    }
    const item = {
      title,
      summary,
      source: lane.sourceName,
      sourceGroup: lane.sourceGroup,
      url,
      publishedAt,
      publishedAtSource: 'feed_timestamp',
      timestampConfidence: 'high',
      category: lane.sectionKey,
      region: lane.sectionKey === 'muscat' ? 'om' : 'in',
      language: 'en',
      feedPosition: index + 1,
      feedLength: blocks.length,
    };
    const images=imagesFromEntry(block,url);
    if(images.length){item.imageUrl=images[0];item.imageSource='publisher_feed';if(images.length>1)item.imageAlternatives=images.slice(1);}
    item.id = (yield storyKey(item)).slice(0,16);
    const legacyUrl = legacyCanonicalUrl(item.url);
    if (legacyUrl) { const legacyId = (yield legacyUrl).slice(0,16); if (legacyId !== item.id) item.legacyId = legacyId; }
    if (seen.has(item.id)) {
      diagnostics.duplicatesRejected += 1;
      continue;
    }
    seen.add(item.id);
    if (lane.sectionKey === 'topStories') {
      item.topFeedRank = index + 1;
      item.topFeedSource = lane.laneId;
      item.canonicalId = item.id;
    }
    items.push(item);
  }
  // Optional media must not make an otherwise usable lane exceed its existing payload budget.
  const size=()=>new TextEncoder().encode(JSON.stringify({items,diagnostics})).byteLength;
  if(size()>LIVE_MAX_LANE_PAYLOAD_BYTES){for(const item of [...items].reverse()){delete item.imageAlternatives;if(size()<=LIVE_MAX_LANE_PAYLOAD_BYTES)break;}}
  if(size()>LIVE_MAX_LANE_PAYLOAD_BYTES){for(const item of [...items].reverse()){delete item.imageUrl;delete item.imageSource;if(size()<=LIVE_MAX_LANE_PAYLOAD_BYTES)break;}}
  return { items, diagnostics };
}

export async function readResponseTextWithLimit(response, maxBytes = LIVE_MAX_FEED_BYTES) {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > maxBytes) {
    const error = new Error(`Feed response declares ${declared} bytes; limit is ${maxBytes}`);
    error.code = 'FEED_BODY_TOO_LARGE';
    throw error;
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let output = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        const error = new Error(`Feed response exceeded ${maxBytes} bytes`);
        error.code = 'FEED_BODY_TOO_LARGE';
        throw error;
      }
      output += decoder.decode(value, { stream: true });
    }
    output += decoder.decode();
    return output;
  } finally {
    if (bytes > maxBytes) await reader.cancel('feed body limit exceeded');
    reader.releaseLock();
  }
}

function dedupeAndCap(items) {
  const sorted = [...items].sort((a, b) => Number(b.publishedAt || 0) - Number(a.publishedAt || 0));
  const seen = new Set();
  const result = [];
  for (const item of sorted) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
    if (result.length >= LIVE_MAX_STORIES_PER_SECTION) break;
  }
  return result;
}

export function assembleLiveSectionsData(laneResults, nowMs) {
  const sections = {};
  const sourceHealth = {};
  const ordered = [...laneResults].sort((a, b) => a.lane.laneId.localeCompare(b.lane.laneId));
  for (const result of ordered) {
    const sectionKey = result.lane.sectionKey;
    if (!sections[sectionKey]) sections[sectionKey] = [];
    sections[sectionKey].push(...result.items);
    sourceHealth[result.lane.laneId] = {
      section: sectionKey,
      sourceGroup: result.lane.sourceGroup,
      disposition: result.disposition,
      itemCount: result.items.length,
      httpStatus: result.httpStatus,
      errorCode: result.errorCode,
      diagnostics: result.diagnostics,
    };
  }

  const indiaCandidates = sections.india || [];
  const tamilNaduCandidates = [...(sections.tn || [])];
  for (const item of indiaCandidates) {
    if (isTamilNaduStory(item)) tamilNaduCandidates.push({ ...item, category: 'tn' });
  }
  if (sections.india) {
    sections.india = removeRegionalSectionOverlap(indiaCandidates, 'india', tamilNaduCandidates);
  }
  if (sections.tn || tamilNaduCandidates.length > 0) {
    sections.tn = removeRegionalSectionOverlap(tamilNaduCandidates, 'tn', sections.india);
  }

  for (const sectionKey of Object.keys(sections)) sections[sectionKey] = dedupeAndCap(sections[sectionKey]);
  for (const [child, parent] of Object.entries(SECTION_BACKFILL)) {
    const current = sections[child] || [];
    if (current.length >= 10) continue;
    const childIds = new Set(current.map(item => item.id));
    const extras = [];
    for (const story of sections[parent] || []) {
      if (childIds.has(story.id)) continue;
      childIds.add(story.id);
      extras.push({ ...story, backfilledFrom: parent });
      if (current.length + extras.length >= 10) break;
    }
    sections[child] = [...current, ...extras];
  }
  const topFeedItems = (sections.topStories || []).map((item, index) => ({
    ...item,
    topFeedRank: item.topFeedRank || index + 1,
    topFeedSource: item.topFeedSource || 'sections-topStories',
  }));
  return { nowMs, sectionItems: sections, topFeedItems, settings: {}, sourceHealth };
}

