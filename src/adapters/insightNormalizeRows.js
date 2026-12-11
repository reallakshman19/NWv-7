import {DEFAULT_CONFIG,normalizeStory} from '../insight/src/index.ts';
import {getEmbeddings} from './embeddingsAdapter.js';
import {extractLocalStorySignals} from './nlpAdapter.js';
import {isValidSnapshotStory} from './insightSnapshotIntake.js';
import {isInsightReportCurrent,pruneInsightRevisions} from '../services/insightRetention.js';
import {getInsightSnapshotSignals} from './insightSnapshotSignalAdapter.js';
import {featureSignalKey,reusableFeatures} from './insightFeatureReuse.js';
export async function normalizeRawStories(rawStories, slot, cfg = DEFAULT_CONFIG, referenceTime = undefined, reuse = undefined) {
  if (!Array.isArray(rawStories) || rawStories.length === 0) return [];

  const observedAt = referenceTime ?? Date.now();
  const validRawStories = rawStories
    .map((story) => ({
      ...story,
      publishedAt: Number(story?.publishedAt || 0),
      sourceGroup: story?.sourceGroup || story?.source || 'unknown',
      summary: story?.summary || story?.description || '',
      url: story?.url || story?.link || '',
    }))
    .filter((story) => story.title && story.url && isValidSnapshotStory(story) && isInsightReportCurrent(story,observedAt,cfg.MAX_STORY_AGE_HOURS));

  if (validRawStories.length === 0) return [];

  const texts = validRawStories.map((story) => `${story.title || ''} ${story.summary || ''}`.trim());

  // Defensive: a failed embedding batch must not blank the whole slot. Fall back to
  // an empty embedding array; normalizeStory tolerates a missing/short vector.
  const prior=validRawStories.map(raw=>reusableFeatures(raw,reuse));
  const changed=texts.flatMap((text,index)=>prior[index]?[]:[{text,index}]);
  const embeddings=new Map();
  try {
    const vectors=await getEmbeddings(changed.map(row=>row.text));
    changed.forEach((row,i)=>embeddings.set(row.index,vectors[i]));
  } catch (error) {
    console.warn('[InsightFetcher] getEmbeddings failed; continuing without embeddings:', error?.message || error);
    // Keep the original empty-vector recovery path.
  }

  const enriched = await Promise.all(validRawStories.map(async (raw, index) => {
    // Defensive: one bad story (NLP throw, malformed fields) must not reject the
    // whole Promise.all batch — return null and let the filter below drop it.
    try {
      const text = texts[index];
      const cached=prior[index];
      const collectorSignals = cached||getInsightSnapshotSignals(raw);
      const [entities, keywords, verbs, numbers] = cached?[cached.entities,cached.keywords,cached.verbs,cached.numbers]:collectorSignals.hasCollectorSignals
        ? [
            collectorSignals.entities,
            collectorSignals.keywords,
            collectorSignals.verbs,
            collectorSignals.numbers,
          ]
        : await extractLocalStorySignals(text);

      return normalizeStory(
        {
          ...pruneInsightRevisions(raw,observedAt),
          normalizationSignalKey:featureSignalKey(raw),
          angleHints: collectorSignals.angleHints,
          storySignals: {
            ...(raw.storySignals || {}),
            topicTokens: collectorSignals.topicTokens,
            numbers,
            angleHints: collectorSignals.angleHints,
          },
        },
        slot,
        cfg,
        cached?.embedding ?? embeddings.get(index) ?? [],
        entities,
        keywords,
        verbs,
        numbers,
        observedAt,
      );
    } catch (error) {
      console.warn(`[InsightFetcher] Skipping story during normalization (${raw?.id || raw?.url || 'unknown'}):`, error?.message || error);
      return null;
    }
  }));

  return enriched.filter(Boolean);
}

