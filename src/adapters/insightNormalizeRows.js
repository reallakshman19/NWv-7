import {DEFAULT_CONFIG,normalizeStory} from '../insight/src/index.ts';
import {getEmbeddings} from './embeddingsAdapter.js';
import {extractEntities,extractVerbs,extractNumbers,extractKeywords} from './nlpAdapter.js';
import {isValidSnapshotStory} from './insightSnapshotIntake.js';
import INSIGHT_POLICY from '../../config/insight_policy.json';
import {getInsightSnapshotSignals} from './insightSnapshotSignalAdapter.js';
export async function normalizeRawStories(rawStories, slot, cfg = DEFAULT_CONFIG, referenceTime = undefined) {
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
    .filter((story) => story.title && story.url && isValidSnapshotStory(story) && story.publishedAt <= observedAt && observedAt - story.publishedAt <= (INSIGHT_POLICY.staleMaxAgeHours || 48) * 3_600_000);

  if (validRawStories.length === 0) return [];

  const texts = validRawStories.map((story) => `${story.title || ''} ${story.summary || ''}`.trim());

  // Defensive: a failed embedding batch must not blank the whole slot. Fall back to
  // an empty embedding array; normalizeStory tolerates a missing/short vector.
  let embeddings = [];
  try {
    embeddings = await getEmbeddings(texts);
  } catch (error) {
    console.warn('[InsightFetcher] getEmbeddings failed; continuing without embeddings:', error?.message || error);
    embeddings = [];
  }

  const enriched = await Promise.all(validRawStories.map(async (raw, index) => {
    // Defensive: one bad story (NLP throw, malformed fields) must not reject the
    // whole Promise.all batch — return null and let the filter below drop it.
    try {
      const text = texts[index];
      const collectorSignals = getInsightSnapshotSignals(raw);
      const [entities, keywords, verbs, numbers] = collectorSignals.hasCollectorSignals
        ? [
            collectorSignals.entities,
            collectorSignals.keywords,
            collectorSignals.verbs,
            collectorSignals.numbers,
          ]
        : await Promise.all([
            extractEntities(text),
            extractKeywords(text),
            extractVerbs(text),
            extractNumbers(text),
          ]);

      return normalizeStory(
        {
          ...raw,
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
        embeddings[index] || [],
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

