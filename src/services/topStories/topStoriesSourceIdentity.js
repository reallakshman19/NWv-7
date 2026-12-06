import { canonicalNewsUrl } from '../newsStoryIdentity.js';
import publisherIdentity from '../../../config/news_publisher_identity.json' with { type: 'json' };

export const TOP_STORIES_SOURCE_IDENTITY_VERSION =
  'nw-top-stories-source-identity-v2';

function textValue(value) {
  return String(value || '').trim().toLowerCase();
}

function sourceToken(value) {
  const raw = textValue(value);
  if (!raw) return '';
  return raw
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Source labels support legacy rows, but an origin must match a publisher's
// actual domain (or a DNS child of it) to receive that publisher's credit.
const PUBLISHER_DOMAINS = publisherIdentity.domains;
const DOMAIN_VERIFIED_FAMILIES = new Set(PUBLISHER_DOMAINS.map(([, family]) => family));

function publisherFamilyFromHost(hostname) {
  const host = textValue(hostname).replace(/\.$/, '');
  const matchingDomain = PUBLISHER_DOMAINS.find(([domain]) =>
    host === domain || host.endsWith('.' + domain));
  return matchingDomain?.[1] || '';
}

const EXACT_ALIASES = new Map(publisherIdentity.aliases);

const FAMILY_PREFIXES = Object.freeze(publisherIdentity.prefixes);

export function getSourceFamily(value) {
  const raw = textValue(value);
  // A URL/domain is never a display label. Unknown hostnames cannot use the
  // alias-prefix rules reserved for labels such as BBC World.
  if (/^https?:\/\//.test(raw) || /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\.?$/.test(raw)) {
    const address = canonicalNewsUrl(raw.includes('://') ? raw : 'https://' + raw);
    return address ? publisherFamilyFromHost(new URL(address).hostname) : '';
  }
  const token = sourceToken(value);
  if (!token) return '';
  if (EXACT_ALIASES.has(token)) return EXACT_ALIASES.get(token);
  const prefixMatch = FAMILY_PREFIXES.find(([prefix]) => (
    token === prefix || token.startsWith(`${prefix}_`)
  ));
  return prefixMatch?.[1] || token;
}

function isUsefulFamily(value) {
  return Boolean(value && !['unknown', 'source', 'publisher'].includes(value));
}

export function getStorySourceFamily(story = {}) {
  const groupFamily = getSourceFamily(story.sourceGroup);
  const sourceFamily = getSourceFamily(story.source);
  const rawUrl = story.url || story.link || story.canonicalUrl || story.canonical_url || '';
  if (rawUrl) {
    const address = canonicalNewsUrl(rawUrl);
    const actualFamily = address ? publisherFamilyFromHost(new URL(address).hostname) : '';
    if (actualFamily) return actualFamily;
    for (const family of [groupFamily, sourceFamily]) {
      if (isUsefulFamily(family) && !DOMAIN_VERIFIED_FAMILIES.has(family)) return family;
    }
    return 'unknown';
  }
  if (groupFamily === 'google_news' && isUsefulFamily(sourceFamily) && sourceFamily !== 'google_news') {
    return sourceFamily;
  }
  if (isUsefulFamily(groupFamily)) return groupFamily;
  if (isUsefulFamily(sourceFamily)) return sourceFamily;
  return groupFamily || sourceFamily || 'unknown';
}

function removeAggregatorWrapperWhenPublisherKnown(families) {
  const hasKnownPublisher = [...families].some(family => family !== 'google_news');
  if (hasKnownPublisher) families.delete('google_news');
  return families;
}

export function getStorySourceFamilies(story = {}) {
  const families = new Set(
    (Array.isArray(story.allSources) ? story.allSources : [])
      .map(getSourceFamily)
      .filter(isUsefulFamily),
  );
  const primary = getStorySourceFamily(story);
  if (isUsefulFamily(primary)) families.add(primary);
  removeAggregatorWrapperWhenPublisherKnown(families);
  return [...families];
}

export function isAggregatorSourceFamily(value) {
  return getSourceFamily(value) === 'google_news';
}

export const __topStoriesSourceIdentityInternalsForTest = {
  sourceToken,
  removeAggregatorWrapperWhenPublisherKnown,
};
