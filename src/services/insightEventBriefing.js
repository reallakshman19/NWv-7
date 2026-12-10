import { canonicalPublisherFamily, isVerifiedPublisherFamily } from '../insight/src/pipeline/publisherIdentity.ts';
import { publicationTime } from './breakingNewsIntelligence.js';
import { extractAttributedDevelopment, isExplicitCorrection } from './insightClaimTransitions.js';
import { sourceOriginEvidence } from './insightSourceOrigin.js';
import { catalogParents, groupResolvedLineage, reportKind } from './insightEventCatalog.js';

const text = value => typeof value === 'string' ? value.trim() : '';
const ids = value => Array.isArray(value) ? value.filter(id => typeof id === 'string' && id) : [];
const lookup = (map, id) => map instanceof Map ? map.get(id) : map?.[id];
const uniq = values => [...new Set(values.filter(Boolean))];
export const normalizeInsightText = value => text(value).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function safeReportUrl(value) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
function report(id, story, hidden) {
  const publisher = text(story.source || story.sourceGroup) || 'Unknown publisher';
  const family = canonicalPublisherFamily(story);
  const knownPublisher = isVerifiedPublisherFamily(story) && !/^(unknown(?:_.*)?|source|publisher|unattributed)$/.test(family);
  const origin = sourceOriginEvidence(story);
  const uncertainTime = /unknown|inferred|estimated/i.test(text(story.timestampConfidence));
  return {
    id, publisher, publisherFamily: knownPublisher ? (family==='ndtv_profit'?'ndtv':family) : null,
    attributedOrigin: origin.agency, originKind: origin.kind, relay: origin.relay, title: text(story.title), excerpt: text(story.summary),
    url: safeReportUrl(story.canonicalUrl) || safeReportUrl(story.url),
    publishedAt: uncertainTime ? null : (publicationTime(story.publishedAt)||null),
    category: text(story.category), region: text(story.region),
    role: text(story.evolutionRole || story.angle), hidden,
    kind: reportKind(story),
    places: uniq(story.entities?.places || []),
    domain: text(story.sectionDomain || story.sourceContentDomain),
    correction: isExplicitCorrection({title:text(story.title),excerpt:text(story.summary)}),
    contentKey: normalizeInsightText(story.canonicalText || (text(story.title) + ' ' + text(story.summary))),
  };
}
// No generated proposition is inferred from lexical novelty. A correction is
// displayed as a source-marked correction, not as independently verified truth.
function latestCorrection(reports) {
  return reports.find(row => !row.hidden && row.correction && row.url && row.publishedAt && row.title
    && !reports.some(other => other.id !== row.id && other.contentKey && other.contentKey === row.contentKey
      && other.publishedAt && other.publishedAt <= row.publishedAt)) || null;
}
export function buildEventBriefings(result) {
  const lineage = groupResolvedLineage(result);
  const featured = new Set((result?.parents || []).map(parent => parent.parentId));
  return catalogParents(result).map((parent, rank) => {
    const aliases = lineage.get(parent.parentId) || [];
    const aliasById = new Map(aliases.map(row => [row.id, row]));
    const hidden = new Set([...ids(parent.hiddenDuplicateIds), ...aliasById.keys()]);
    const memberIds = uniq([...ids(parent.clusterStoryIds), ...ids(parent.childStoryIds), ...hidden]);
    const reports = memberIds.flatMap(id => {
      const alias = aliasById.get(id);
      const story = lookup(result.storiesById, id) || alias?.story;
      return story ? [{...report(id, story, hidden.has(id)), ...(alias ? {suppressionReason:alias.reason, survivorId:alias.survivorId} : {})}] : [];
    }).sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0) || a.id.localeCompare(b.id));
    const visible = reports.filter(row => !row.hidden);
    const headline = text(parent.canonicalHeadline);
    const exactLead = visible.find(row => normalizeInsightText(row.title) === normalizeInsightText(headline) && row.url);
    const lead = exactLead || visible.find(row => row.url) || visible[0] || null;
    return {
      id: parent.parentId, rank, featured: featured.has(parent.parentId), headline: headline || lead?.title || 'Untitled event',
      memberIds, reports, lead, leadMatchesHeadline:Boolean(exactLead), visibleCount: visible.length,
      publisherCount: uniq(visible.map(row => row.publisherFamily)).length,
      originCount: uniq(visible.map(row => row.attributedOrigin)).length,
      relayCount: visible.filter(row => row.relay).length,
      unknownOriginCount: visible.filter(row => !row.attributedOrigin).length,
      missingCount: memberIds.length - reports.length,
      hiddenCount: reports.length - visible.length,
      latest: visible.find(row => row.publishedAt) || null,
      correction: latestCorrection(reports),
      development: extractAttributedDevelopment(visible),
      searchText: normalizeInsightText([headline,...visible.flatMap(row=>[row.title,row.category,row.region,...row.places]),...(parent.keyEntities||[]),...(parent.keyPlaces||[]),...(parent.keyVerbs||[])].join(' ')),
      categories: uniq(visible.map(row => row.category || (row.domain !== 'unknown' ? row.domain : ''))),
      regions: uniq(visible.map(row => row.region)),
      places: uniq(visible.flatMap(row => row.places)),
      reportKinds: uniq(visible.map(row => row.kind)),
      contextOnly: visible.length > 0 && visible.every(row => row.kind === 'analysis' || row.kind === 'opinion' || row.kind === 'context'),
      weak: Boolean(parent.weakTree),
      score: parent.finalParentScore,
    };
  });
}
// The parent ID is rank/seed-derived. Reconcile on actual membership; if two
// candidates overlap, require explicit reader selection instead of guessing.
export function resolveBriefingSelection(events, selection) {
  if (!selection) return {event: events[0] || null, state: 'initial'};
  const prior = new Set(selection.memberIds);
  const overlaps = events.filter(event => event.memberIds.some(id => prior.has(id)));
  if (overlaps.length === 1) return {event: overlaps[0], state: 'retained'};
  return {event: null, state: overlaps.length > 1 ? 'ambiguous' : 'absent'};
}
export function filterBriefings(events, query, category, region, sort) {
  const q = normalizeInsightText(query);
  const filtered = events.filter(event => (!category || event.categories.includes(category))
    && (!region || event.regions.includes(region))
    && (!q || event.searchText.includes(q)));
  if (sort === 'latest') filtered.sort((a,b) => (b.latest?.publishedAt || 0) - (a.latest?.publishedAt || 0) || a.rank-b.rank);
  if (sort === 'coverage') filtered.sort((a,b) => b.visibleCount-a.visibleCount || a.rank-b.rank);
  return filtered;
}
export function insightEvidenceRevisionSignature(result) {
  const parents = catalogParents(result);
  const membership = uniq(parents.flatMap(parent => [...ids(parent.clusterStoryIds), ...ids(parent.childStoryIds), ...ids(parent.hiddenDuplicateIds)])).sort();
  return JSON.stringify([
    parents.map(parent => [parent.parentId, parent.canonicalHeadline, parent.canonicalSummary, parent.hiddenDuplicateIds, parent.finalParentScore]),
    (result?.reportLineage || []).map(row => [row.id,row.survivorId,row.parentId,row.state,row.reason,row.story?.title,row.story?.summary,row.story?.url,row.story?.publishedAt]),
    membership.map(id => {
      const row = lookup(result?.storiesById, id);
      return row ? [id,row.title,row.summary,row.canonicalTextHash,row.publishedAt,row.timestampConfidence,row.url,row.canonicalUrl,row.source,row.sourceGroup,row.sourceDistributionType,row.sourceOrigin,row.wireService,row.wireOrigin,row.originalPublisher,row.storySignals?.wireOrigin,row.byline,row.author,row.category,row.region,row.canonicalText,row.correctionMarker,row.angle,row.evolutionRole,row.informationDelta] : [id,null];
    }),
  ]);
}
