import { buildTopicQuery } from '../utils/topicQueryBuilder.js';
import { fetchAndParseFeed } from './rssAggregator.js';
import { updateTopicLastFetched } from '../utils/storage.js';
import { followingWindowMs } from './followingDesk.js';
import { canSearchPrivately } from './followingSchedule.js';
import { inferTopicCountryEdition } from '../utils/topicCountryInference.js';
import { makeEnvelope } from '../data/dataEnvelope.js';

const TOPIC_SEARCH_URL = '/api/public/topic-search';

async function searchThroughOwnSite(query, options, timeRange, signal) {
    const response = await fetch(TOPIC_SEARCH_URL, {
        method: 'POST', signal, cache: 'no-store', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, country: options.country, lang: options.lang, type: options.type || '', timeRange,
            includeTerms: options.includeTerms || [], excludeTerms: options.excludeTerms || [] }),
    });
    if (!response.ok) throw new Error(`Topic search returned ${response.status}`);
    const body = await response.json();
    if (!Array.isArray(body?.items)) throw new Error('Topic search returned no list');
    return body.items;
}

function getTopicDatasetId(topic) {
    return `topic:${topic?.id || topic?.query || topic?.name || 'unknown'}`;
}

function getTopicDisplayName(topic) {
    return topic?.name || topic?.query || topic?.id || 'unknown';
}

function failedTopicEnvelope(topic, message, diagnosticsEvent = 'topic_fetch_failed') {
    return makeEnvelope({
        ok: false,
        datasetId: getTopicDatasetId(topic),
        data: [],
        source: 'failed',
        freshness: 'unknown',
        error: message,
        validation: {
            passed: false,
            errors: [message],
            warnings: [],
        },
        diagnostics: [
            {
                event: diagnosticsEvent,
                severity: 'error',
                message,
            },
        ],
    });
}

/**
 * Fetches news articles for a specific followed topic.
 * Returns a canonical DataEnvelope.
 */
export async function fetchTopicNews(topic, { recordCheck = true, signal } = {}) {
    const datasetId = getTopicDatasetId(topic);
    const topicName = getTopicDisplayName(topic);
    const query = topic?.query || topic?.name;

    if (!query) {
        return failedTopicEnvelope(
            topic,
            'Invalid topic: missing query/name',
            'topic_fetch_invalid'
        );
    }

    try {
        const maxAge = followingWindowMs(topic?.options?.timeRange);
        const now = Date.now();
        const hours = Math.ceil(maxAge / 3_600_000);
        const searchWindow = hours % 24 === 0 ? `${hours / 24}d` : `${hours}h`;
        const articles = canSearchPrivately()
            ? await searchThroughOwnSite(query, { ...inferTopicCountryEdition(query), ...topic?.options }, searchWindow, signal)
            : await fetchAndParseFeed(buildTopicQuery(query, { ...topic?.options, timeRange: searchWindow }), 'following', { acceptEmpty: true, bypassCache: true, signal });
        if (recordCheck && topic?.id) updateTopicLastFetched(topic.id);
        const filteredArticles = (Array.isArray(articles) ? articles : []).filter(article => {
            const stamp = typeof article?.publishedAt === 'number' ? article.publishedAt : Date.parse(article?.publishedAt);
            return Number.isFinite(stamp) && stamp > 0 && stamp <= now && now - stamp <= maxAge;
        });

        const articlesWithTopic = filteredArticles.map(article => ({
            ...article,
            topicId: topic?.id,
            topicName: topic?.name || topicName,
            context: 'following'
        }));

        return makeEnvelope({
            ok: true,
            datasetId,
            data: articlesWithTopic,
            source: 'live',
            freshness: articlesWithTopic.length > 0 ? 'fresh' : 'empty',
            generatedAt: Date.now(),
            validation: {
                passed: true,
                errors: [],
                warnings: articlesWithTopic.length === 0 ? ['topic_returned_no_articles'] : [],
            },
            diagnostics: [
                {
                    event: 'topic_fetch_success',
                    severity: 'info',
                    message: `${articlesWithTopic.length} article(s) loaded`,
                },
            ],
        });

    } catch (error) {
        const message = error?.name === 'TimeoutError'
            ? 'TimeoutError'
            : (error?.message || String(error));

        if (!signal?.aborted) console.error('[TopicService] Broader topic search failed:', error);

        return failedTopicEnvelope(topic, message);
    }
}

/**
 * Fetches news for all followed topics in parallel.
 * Preserves compatibility by returning { [topicId]: Article[] | DataEnvelope }.
 */
export async function fetchAllTopicsNews(followedTopics) {
    if (!followedTopics || followedTopics.length === 0) return {};

    const results = await Promise.allSettled(
        followedTopics.map(topic => fetchTopicNews(topic))
    );

    const byTopic = {};

    results.forEach((result, index) => {
        const topic = followedTopics[index];
        const topicId = topic?.id;

        if (!topicId) return;

        if (result.status === 'fulfilled') {
            const env = result.value;

            if (Array.isArray(env)) {
                byTopic[topicId] = env;
                return;
            }

            if (env?.ok === true && Array.isArray(env.data)) {
                byTopic[topicId] = env.data;
                return;
            }

            byTopic[topicId] = env;
            return;
        }

        const message = result.reason?.message || String(result.reason);

        byTopic[topicId] = failedTopicEnvelope(topic, message);
    });

    return byTopic;
}
