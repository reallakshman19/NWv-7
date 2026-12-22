import {
  makeEnvelope,
  ENVELOPE_SOURCES,
  ENVELOPE_FRESHNESS,
} from '../dataEnvelope.js';
import { applyDatasetSlo } from '../slo/applyDatasetSlo.js';
import { load as loadSectionsDataset } from './sectionsDataset.js';
import { loadBuzzRetainedSnapshot, loadHubRetainedSnapshot } from '../../adapters/buzzRetentionFetcher.js';

import { loadAppSections, sectionPreferenceKey } from '../orchestrator/appSectionsRequest.js';
import { getSettings } from '../../utils/storage.js';
import { hubCategory } from '../../config/hubCategories.js';
import { classifyEntertainment as classifyEntertainmentStory, classifySocialRegion, hasTrendSignal, isAiStory } from '../../services/hub/hubClassifier.js';
import { distinctBuzzArticles as uniqByBuzzItem } from '../../services/buzzArticleDedupe.js';

function textOf(item) {
  return [
    item?.title,
    item?.headline,
    item?.description,
    item?.summary,
    item?.source,
    item?.category,
    item?.section,
  ].filter(Boolean).join(' ').toLowerCase();
}

function includesAny(item, terms) {
  const text = textOf(item);
  return terms.some(term => text.includes(term));
}

// Region tags supplied by feeds are often wrong, so wording and URL decide.
const classifyEntertainmentItem = item => classifyEntertainmentStory(item);

function hasAiSignal(item) {
  return /\bai\b/i.test(textOf(item)) || isAiStory(item);
}

function classifyEntertainment(items = []) {
  const buckets = Object.fromEntries(hubCategory('entertainment').subs
    .filter(sub => sub.id !== 'other').map(sub => [sub.id, []]));

  items.forEach(item => {
    const region = classifyEntertainmentItem(item);
    if (buckets[region]) buckets[region].push({ ...item, region });
  });

  return buckets;
}

function distributeSocialTrends(items = []) {
  const buckets = {
    world: [],
    india: [],
    tamilnadu: [],
    muscat: [],
  };

  items.forEach(item => buckets[classifySocialRegion(item)].push(item));

  return buckets;
}

function sourceDominance(items = []) {
  if (items.length === 0) {
    return {
      topSource: null,
      ratio: 0,
      counts: {},
    };
  }

  const counts = {};

  items.forEach(item => {
    const source = item?.source || 'Unknown';
    counts[source] = (counts[source] || 0) + 1;
  });

  const [topSource, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || [null, 0];

  return {
    topSource,
    ratio: count / items.length,
    counts,
  };
}

function getTechnologyItemsWithFallback(sectionsEnv, diagnostics = []) {
  const sourceSections = sectionsEnv?.data?.sections || {};
  const rawSections = sectionsEnv?.data?.raw || {};
  const frontPage = sectionsEnv?.data?.frontPage || [];

  const fromBuckets = uniqByBuzzItem([
    ...(sourceSections.technology || []),
    ...(rawSections.technology || []),
    ...frontPage.filter(item => item?.section === 'technology' || includesAny(item, ['startup', 'technology', 'software', 'chip', 'ai'])),
  ]);

  if (fromBuckets.length > 0) {
    diagnostics.push({
      event: 'buzzDataset.technology_recovered_from_sections',
      severity: 'info',
      message: `Recovered ${fromBuckets.length} technology item(s) from section/raw/front-page data`,
    });
    return fromBuckets;
  }

  // Technology was already requested by the canonical Sections acquisition.
  return [];
}

function splitTechnologyCards(technologyItems = []) {
  const aiCards = technologyItems.filter(hasAiSignal).slice(0, 20);
  let techCards = technologyItems.filter(item => !hasAiSignal(item)).slice(0, 20);

  if (techCards.length === 0 && technologyItems.length > 0) {
    techCards = technologyItems.slice(0, 20);
  }

  return {
    techCards,
    aiCards,
  };
}

export async function load() {
  const [sectionsResult, rollingResult, hubResult] = await Promise.allSettled([
    loadAppSections(loadSectionsDataset, {
      reader: true,
      preferenceKey: sectionPreferenceKey(getSettings()),
    }),
    loadBuzzRetainedSnapshot(),
    loadHubRetainedSnapshot(),
  ]);
  const sectionsEnv = sectionsResult.status === 'fulfilled' ? sectionsResult.value : {};
  const rolling = rollingResult.status === 'fulfilled' ? rollingResult.value : {
    ok: false, reason: 'buzz_retention_unavailable',
  };
  const hub = hubResult.status === 'fulfilled' && hubResult.value ? hubResult.value : { ok: false, reason: 'hub_retention_unavailable' };
  const diagnostics = [{
    event: 'buzzDataset.rolling_retention',
    severity: rolling.ok ? 'info' : 'warn',
    message: rolling.ok
      ? `Rolling Buzz retention admitted ${rolling.items.length} source-dated article(s)`
      : `Rolling Buzz retention unavailable: ${rolling.reason || 'unknown'}`,
    details: { source: rolling.source, rejectedAtRuntime: rolling.rejectedAtRuntime || 0 },
  }, {
    event: 'buzzDataset.hub_categories',
    severity: hub.ok ? 'info' : 'warn',
    message: hub.ok
      ? `Hub categories admitted ${hub.items.length} source-dated article(s)`
      : `Hub categories unavailable: ${hub.reason || 'unknown'}`,
  }];

  if (sectionsResult.status === 'rejected') diagnostics.push({
    event: 'buzzDataset.sections_unavailable',
    severity: 'warn',
    message: sectionsResult.reason?.message || 'Sections unavailable',
  });

  const sourceSections = sectionsEnv.data?.sections || {};
  const retainedSections = rolling.ok ? { ...rolling.sections } : {};
  if (hub.ok) {
    for (const [lane, rows] of Object.entries(hub.sections)) retainedSections[lane] = [...(retainedSections[lane] || []), ...rows];
  }
  // Lanes the Buzz file never carried: verified Hub rows first, then Sections.
  const extraLanes = Object.fromEntries(['sports', 'science', 'health', 'gaming', 'business'].map(lane => [lane,
    uniqByBuzzItem([...(retainedSections[lane] || []), ...(sourceSections[lane] || [])])]));
  const entertainmentItems = uniqByBuzzItem([
    ...(retainedSections.entertainment || []),
    ...(sourceSections.entertainment || []),
  ]);

  const socialItems = uniqByBuzzItem([
    ...(retainedSections.social || []),
    ...(sourceSections.social || []),
    ...(sourceSections.world || []).filter(hasTrendSignal),
    ...(sourceSections.india || []).filter(hasTrendSignal),
    ...(sourceSections.chennai || []).filter(hasTrendSignal),
    ...(sourceSections.local || []).filter(hasTrendSignal),
  ]);

  const technologyItems = uniqByBuzzItem([
    ...(retainedSections.technology || []),
    ...getTechnologyItemsWithFallback(sectionsEnv, diagnostics),
  ]);
  const { techCards, aiCards } = splitTechnologyCards(technologyItems);

  const entertainment = classifyEntertainment(entertainmentItems);
  const socialTrends = distributeSocialTrends(socialItems);

  const allBuzzItems = [
    ...entertainmentItems,
    ...socialItems,
    ...technologyItems,
    ...Object.values(extraLanes).flat(),
  ];

  const dominance = sourceDominance(allBuzzItems);
  const ok = allBuzzItems.length > 0;

  const envelope = makeEnvelope({
    ok,
    datasetId: 'buzz',
    data: {
      entertainment,
      socialTrends,
      techCards,
      aiCards,
      sourceSections: {
        ...sourceSections,
        ...extraLanes,
        entertainment: entertainmentItems,
        social: socialItems,
        technology: technologyItems,
      },
      raw: {
        sections: sectionsEnv.data,
        sourceDominance: dominance,
        buzzRollingRetention: { loaded: rolling.ok, source: rolling.source,
          rejectedAtRuntime: rolling.rejectedAtRuntime || 0 },
      },
    },
    source: sectionsEnv.source || ENVELOPE_SOURCES.LIVE,
    freshness: !ok ? ENVELOPE_FRESHNESS.EMPTY
      : rolling.ok && allBuzzItems.some(item => item._buzzRetained)
        ? ENVELOPE_FRESHNESS.STALE : ENVELOPE_FRESHNESS.FRESH,
    error: ok ? null : 'buzz unavailable',
    validation: {
      passed: ok,
      errors: ok ? [] : ['buzz_unavailable'],
      warnings: [
        ...(sectionsEnv.validation?.warnings || []),
        technologyItems.length === 0 ? 'buzz_technology_unavailable_after_fallback' : null,
        dominance.ratio > 0.45 ? `source_dominance:${dominance.topSource}` : null,
      ].filter(Boolean),
    },
    diagnostics: [
      ...(sectionsEnv.diagnostics || []),
      ...diagnostics,
      {
        event: 'buzzDataset.loaded',
        severity: ok ? 'info' : 'warn',
        message: `Buzz dataset created with ${allBuzzItems.length} item(s)`,
        details: {
          entertainmentCount: entertainmentItems.length,
          socialCount: socialItems.length,
          techCount: techCards.length,
          aiCount: aiCards.length,
          dominance,
        },
      },
    ],
  });

  return applyDatasetSlo(envelope);
}

export const __buzzDatasetInternalsForTest = {
  classifyEntertainment,
  classifyEntertainmentItem,
  distributeSocialTrends,
  sourceDominance,
  hasAiSignal,
  splitTechnologyCards,
};
