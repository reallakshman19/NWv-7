import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';
import { canonicalPublisherFamily, isVerifiedPublisherFamily } from '../insight/src/pipeline/publisherIdentity.ts';
import { publicationTime } from './breakingNewsIntelligence.js';
import { extractAttributedDevelopment, extractReportedChanges } from './insightClaimTransitions.js';
import {storyRegistryIndex} from './insightStoryRegistry.js';
import {editorialEvidenceFor} from './insightEditorialBrief.js';
import { sourceOriginEvidence } from './insightSourceOrigin.js';
import {classifyNewsTopics,CONTEXT_KINDS} from './insightNewsFacets.js';
import {articleImageCandidates} from '../features/home/articlePresentation.js';
import { catalogParents, groupResolvedLineage, reportKind, relatedEventIndex, internalThreadWitnessIndex } from './insightEventCatalog.js';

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
function report(id, story, hidden, prepared, facets) {
  const publisher = text(story.source || story.sourceGroup) || 'Unknown publisher';
  const family = canonicalPublisherFamily(story);
  const knownPublisher = isVerifiedPublisherFamily(story) && !/^(unknown(?:_.*)?|source|publisher|unattributed)$/.test(family);
  const origin = sourceOriginEvidence(story);
  const uncertainTime = /unknown|inferred|estimated/i.test(text(story.timestampConfidence));
  let evidence;
  return {
    id, publisher, publisherFamily: knownPublisher ? (family==='ndtv_profit'?'ndtv':family) : null,
    attributedOrigin: origin.agency, originKind: origin.kind, relay: origin.relay, title: text(story.title), excerpt: text(story.summary),
    url: safeReportUrl(story.canonicalUrl) || safeReportUrl(story.url), originalReportUrl: safeReportUrl(story.url),
    publishedAt: uncertainTime ? null : (publicationTime(story.publishedAt)||null),
    timestampConfidence:story.timestampConfidence,publishedAtSource:story.publishedAtSource||story.timestampSource,status:story.status,expiresAt:story.expiresAt,expiryAt:story.expiryAt,eventDate:story.eventDate,eventOccurrenceId:story.eventOccurrenceId,incidentId:story.incidentId,
    category: text(story.category), region: text(story.region),
    source: publisher, imageUrl: story.imageUrl, image: story.image, thumbnail: story.thumbnail,
    imageAlternatives: story.imageAlternatives, imageObservations: story.imageObservations,
    imageSource: text(story.imageSource), imagePublisher: text(story.imagePublisher), imageArticleUrl: safeReportUrl(story.imageArticleUrl), imageWidth: story.imageWidth, imageHeight: story.imageHeight,
    role: text(story.evolutionRole || story.angle), hidden,
    kind: facets.kind,
    get editorialEvidence(){return evidence??=editorialEvidenceFor(prepared?{...story,editorialEvidence:prepared}:story);},
    occurrenceAnchorId:story.occurrenceAnchorId||null,
    threadReference:story.threadReference||null,
    topicEvidence:facets.topics,
    revisionHistory:Array.isArray(story.revisionHistory)?story.revisionHistory:[],
    revisionObservedAt:story.revisionObservedAt??null,revisionId:story.revisionId??null,
    places: uniq(story.entities?.places || []),
    domain: text(story.sectionDomain || story.sourceContentDomain),
    correction: facets.kind==='correction',
    contentKey: normalizeInsightText(story.canonicalText || (text(story.title) + ' ' + text(story.summary))),
  };
}
// No generated proposition is inferred from lexical novelty. A correction is
// displayed as a source-marked correction, not as independently verified truth.
export function latestCorrection(reports) {
  return reports.find(row => !row.hidden && row.correction && row.url && row.publishedAt && row.title
    && !reports.some(other => other.id !== row.id && other.contentKey && other.contentKey === row.contentKey
      && other.publishedAt && other.publishedAt <= row.publishedAt)) || null;
}
export function buildEventBriefings(result) {
  const continuity=storyRegistryIndex(result);
  const lineage = groupResolvedLineage(result);
  const related=relatedEventIndex(result),internalWitnesses=internalThreadWitnessIndex(result);
  const exclusions=new Map();
  for(const row of result?.excludedReports||[]){if(!exclusions.has(row.parentId))exclusions.set(row.parentId,[]);exclusions.get(row.parentId).push(row);}
  const featured = new Set((result?.parents || []).map(parent => parent.parentId));
  // Edition-local classification reuse, shared by list and lazy details.
  const facetMemo=new WeakMap(),sourceMemo=new WeakMap();
  const sourceFields=story=>{
    let value=sourceMemo.get(story);
    if(!value){
      const stamp=/unknown|inferred|estimated/i.test(text(story.timestampConfidence))?0:publicationTime(story.publishedAt)||0;
      value={stamp,url:safeReportUrl(story.canonicalUrl)||safeReportUrl(story.url),headline:normalizeInsightText(story.title),bodyHeadline:normalizeInsightText(publisherHeadlineBody(story))};
      sourceMemo.set(story,value);
    }
    return value;
  };
  const facets=story=>{
    let value=facetMemo.get(story);
    if(!value){value={kind:reportKind(story),topics:classifyNewsTopics(story)};facetMemo.set(story,value);}
    return value;
  };
  return catalogParents(result).map((parent, rank) => {
    const aliases = lineage.get(parent.parentId) || [];
    const excluded=exclusions.get(parent.parentId)||[];
    const aliasById = new Map([...aliases,...excluded].map(row => [row.id, row]));
    const hidden = new Set([...ids(parent.hiddenDuplicateIds), ...aliasById.keys()]);
    const memberIds = uniq([...ids(parent.clusterStoryIds), ...ids(parent.childStoryIds), ...hidden]);
    const entries=memberIds.flatMap(id=>{
      const alias=aliasById.get(id),story=lookup(result.storiesById,id)||alias?.story;
      return story?[{id,story,alias,hidden:hidden.has(id)}]:[];
    });
    const visible=entries.filter(row=>!row.hidden);
    const stamp=story=>sourceFields(story).stamp;
    const order=(a,b)=>stamp(b.story)-stamp(a.story)||a.id.localeCompare(b.id);
    entries.sort(order);
    // Subsequence of the sorted entries is already in identical order.
    visible.length=0;
    for(const row of entries)if(!row.hidden)visible.push(row);
    // Materialize and analyse a report only when an existing detail consumer
    // needs it; repeated reader views share the same immutable projection.
    const projected=new Map();
    const project=row=>{
      if(!row)return null;
      if(!projected.has(row.id))projected.set(row.id,Object.assign(report(row.id,row.story,row.hidden,result.editorialEvidenceById?.[row.id],facets(row.story)),row.alias?{suppressionReason:row.alias.reason,survivorId:row.alias.survivorId}:{}));
      return projected.get(row.id);
    };
    const headline=text(parent.canonicalHeadline);
    const headlineKey=normalizeInsightText(headline);
    const exactLead=visible.find(row=>sourceFields(row.story).headline===headlineKey&&sourceFields(row.story).url)||visible.find(row=>headlineKey&&sourceFields(row.story).bodyHeadline===headlineKey&&sourceFields(row.story).url);
    const leadEntry=exactLead||visible.find(row=>sourceFields(row.story).url)||visible[0];
    const latestEntry=visible.find(row=>stamp(row.story));
    const kinds=uniq(visible.map(row=>facets(row.story).kind));
    const topics=uniq(visible.flatMap(row=>facets(row.story).topics.map(item=>item.label)));
    const directGroups=new Set(visible.map(row=>row.story.occurrenceAnchorId||'report:'+row.id));
    const visibleIds=new Set(visible.map(row=>row.id));
    const referenceCount=visible.filter(row=>row.story.threadReference?.relation==='thread'&&visibleIds.has(row.story.threadReference.anchorReportId)).length;
    const revisionCount=visible.reduce((n,row)=>n+(Array.isArray(row.story.revisionHistory)?row.story.revisionHistory.length:0),0);
    // List/index stays lightweight. Full report rows are only materialized when
    // a reader opens details. Development lane computes facts without retaining
    // every event's report graph.
    let detailed=null,facts=null,reportedChanges=null;
    const getDetails=()=>detailed??=entries.map(project);
    const getFacts=()=>{
      if(facts)return facts;
      const rows=visible.map(project);
      facts={correction:latestCorrection(rows),development:rows.length>1?extractAttributedDevelopment(rows):null};
      return facts;
    };
    const familyOf=story=>{
      const family=canonicalPublisherFamily(story);
      return isVerifiedPublisherFamily(story)&&!/^(unknown(?:_.*)?|source|publisher|unattributed)$/.test(family)?(family==='ndtv_profit'?'ndtv':family):null;
    };
    let originRows;
    const origins=()=>originRows??=visible.map(row=>sourceOriginEvidence(row.story));
    return {
      id:parent.parentId,continuity:continuity.get(parent.parentId)||null,rank,featured:featured.has(parent.parentId),headline:headline||text(leadEntry?.story.title)||'Untitled event',
      memberIds,memberUrls:uniq(entries.map(({story})=>sourceFields(story).url)),get reports(){return getDetails();},get lead(){return project(leadEntry);},get leadHasMedia(){return Boolean(exactLead&&articleImageCandidates(exactLead.story).length);},leadMatchesHeadline:Boolean(exactLead),visibleCount:visible.length,
      publisherCount:uniq(visible.map(row=>familyOf(row.story))).length,
      get originCount(){return uniq(origins().map(row=>row.agency)).length;},
      get relayCount(){return origins().filter(row=>row.relay).length;},
      get unknownOriginCount(){return origins().filter(row=>!row.agency).length;},
      missingCount:memberIds.length-entries.length,hiddenCount:entries.length-visible.length,policyExcludedCount:excluded.length,
      get latest(){return project(latestEntry);},
      get correction(){return getFacts().correction;},
      get development(){return getFacts().development;},
      get reportedChanges(){return reportedChanges??=extractReportedChanges(visible.map(project));},
      matchesExcerpt:query=>visible.some(({story})=>normalizeInsightText(story.summary).includes(query)),
      searchText:normalizeInsightText([headline,...visible.flatMap(({story})=>[story.title,story.category,story.region,...(story.entities?.places||[])]),...(parent.keyEntities||[]),...(parent.keyPlaces||[]),...(parent.keyVerbs||[])].join(' ')),
      categories:uniq(visible.map(({story})=>text(story.category)||text((story.sectionDomain||story.sourceContentDomain)==='unknown'?'':(story.sectionDomain||story.sourceContentDomain)))),
      topics,revisionCount,referenceCount,occurrenceGroupCount:directGroups.size,
      regions:uniq(visible.map(({story})=>text(story.region))),
      places:uniq(visible.flatMap(({story})=>story.entities?.places||[])),
      reportKinds:kinds,
      contextOnly:visible.length>0&&kinds.every(kind=>CONTEXT_KINDS.includes(kind)),
      related:related.get(parent.parentId)||[],internalThreadWitnesses:internalWitnesses.get(parent.parentId)||[],
      weak:Boolean(parent.weakTree),score:parent.finalParentScore,
    };
  });
}
// The parent ID is rank/seed-derived. Reconcile on actual membership; if two
// candidates overlap, require explicit reader selection instead of guessing.
export function resolveBriefingSelection(events, selection) {
  if (!selection) return {event: events[0] || null, state: 'initial'};
  if(selection.storyId){const exact=events.filter(event=>event.continuity?.id===selection.storyId);if(exact.length===1)return {event:exact[0],state:'retained'};}
  const prior = new Set(selection.memberIds||[]),urls=new Set(selection.memberUrls||[]);
  const overlaps = events.filter(event => event.memberIds.some(id => prior.has(id))||(event.memberUrls||[]).some(url=>urls.has(url)));
  if (overlaps.length === 1) return {event: overlaps[0], state: 'retained'};
  if(!overlaps.length&&selection.threadId){const successors=events.filter(event=>event.continuity?.thread?.id===selection.threadId&&event.continuity.thread.basis==='qualified scope');if(successors.length===1)return {event:successors[0],state:'thread-retained'};if(successors.length>1)return {event:null,state:'ambiguous'};}
  return {event: null, state: overlaps.length > 1 ? 'ambiguous' : 'absent'};
}
export function filterBriefings(events, query, category, region, sort) {
  const q = normalizeInsightText(query);
  const filtered = events.filter(event => (!category || (event.topics||event.categories).includes(category) || event.categories.includes(category))
    && (!region || event.regions.includes(region))
    && (!q || event.searchText.includes(q) || event.matchesExcerpt?.(q)));
  if (sort === 'latest') filtered.sort((a,b) => (b.latest?.publishedAt || 0) - (a.latest?.publishedAt || 0) || a.rank-b.rank);
  if (sort === 'coverage') filtered.sort((a,b) => b.visibleCount-a.visibleCount || a.rank-b.rank);
  return filtered;
}
export function insightEvidenceRevisionSignature(result) {
  const parents = catalogParents(result);
  const membership = uniq(parents.flatMap(parent => [...ids(parent.clusterStoryIds), ...ids(parent.childStoryIds), ...ids(parent.hiddenDuplicateIds)])).sort();
  return JSON.stringify([
    parents.map(parent => [parent.parentId, parent.canonicalHeadline, parent.canonicalSummary, parent.hiddenDuplicateIds, parent.finalParentScore]),
    result?.relatedOccurrences||[],
    result?.storyRegistry?.indexedSources||[],
    result?.storyRegistry?.records?.map(row=>[row.id,row.parentId,row.headline,row.history,row.linked,row.predecessors,row.linkEvidence,row.threadId,row.threadAmbiguous,row.source,row.observations,row.sourceObservations,row.firstObservedAt,row.keyObservations,row.threadWitnesses,row.refs])||[],
    (result?.excludedReports||[]).map(row=>[row.id,row.parentId,row.reason,row.story?.title,row.story?.summary,row.story?.url,row.story?.revisionHistory,row.story?.occurrenceAnchorId]),
    (result?.reportLineage || []).map(row => [row.id,row.survivorId,row.parentId,row.state,row.reason,row.story?.title,row.story?.summary,row.story?.url,row.story?.publishedAt]),
    membership.map(id => {
      const row = lookup(result?.storiesById, id);
      return row ? [id,row.title,row.summary,row.canonicalTextHash,row.publishedAt,row.timestampConfidence,row.url,row.canonicalUrl,row.source,row.sourceGroup,row.sourceDistributionType,row.sourceOrigin,row.wireService,row.wireOrigin,row.originalPublisher,row.storySignals?.wireOrigin,row.byline,row.author,row.category,row.region,row.canonicalText,row.correctionMarker,row.angle,row.evolutionRole,row.informationDelta,row.revisionHistory,row.revisionObservedAt,row.revisionId,row.occurrenceAnchorId,row.threadReference,row.imageUrl,row.imageAlternatives,row.imageObservations,row.imagePublisher,row.imageArticleUrl,row.imageWidth,row.imageHeight] : [id,null];
    }),
  ]);
}
