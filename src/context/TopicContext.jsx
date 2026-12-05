/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useState, useEffect, useContext, useRef, useMemo, useCallback } from 'react';
import { getSettings, addFollowedTopic, removeFollowedTopic, addReadArticle, isArticleRead } from '../utils/storage.js';
import { fetchTopicNews } from '../services/topicService.js';
import { sendNotification } from '../utils/notifications.js';
import { useNews } from './NewsContext.jsx';
import { withTimeout } from '../utils/withTimeout.js';
import { inferTopicCountryEdition } from '../utils/topicCountryInference.js';
import {
    followingText, topicSignature, normalizeFollowingFeed, projectFollowing,
    readFollowingCache, writeFollowingCache, FOLLOWING_STARTERS
} from '../services/followingDesk.js';

const TopicContext = createContext(null);
const EMPTY_NEWS = Object.freeze({});
const BUZZ_REUSE_MS = 5 * 60 * 1000;

function currentTopics() {
    const topics = getSettings().followedTopics;
    return Array.isArray(topics) ? topics.filter(topic => topic?.id && (topic.query || topic.name)) : [];
}

function getTopicKey(topic) {
    return followingText(topic?.query || topic?.name);
}
function isDuplicateTopic(existing, topic) {
    return existing.some(item => getTopicKey(item) === getTopicKey(topic));
}
function normalizeTopic(topic) {
    const query = String(topic?.query || topic?.name || '').trim().slice(0, 140);
    const name = String(topic?.name || query).trim().slice(0, 100);
    return {
        name, query, icon: topic?.icon || '📰',
        options: { ...inferTopicCountryEdition(query), timeRange: '7d', ...(topic?.options || {}) },
    };
}
function localStore() {
    try { return window.localStorage; } catch { return null; }
}

export function getTopicUpdateSummary({ newNews, oldNews = {}, followedTopics = [] }) {
    let newCount = 0;
    let topicName = '';

    Object.entries(newNews).forEach(([topicId, articles]) => {
        const oldArticles = oldNews[topicId] || [];

        if (articles.length > 0 && oldArticles.length > 0) {
            const unseen = articles[0].url ? !oldArticles.some(item => item.url === articles[0].url) : articles[0].id !== oldArticles[0].id;
            const newer = !(articles[0].publishedAt && oldArticles[0].publishedAt) || articles[0].publishedAt > oldArticles[0].publishedAt;
            if (unseen && newer) {
                newCount++;
                const topic = followedTopics.find(t => t.id === topicId);
                if (topic) topicName = topic.name;
            }
        }
    });

    return { newCount, topicName };
}

export function notifyTopicUpdates({
    newNews,
    oldNews = {},
    followedTopics = [],
    notify = sendNotification,
}) {
    const { newCount, topicName } = getTopicUpdateSummary({ newNews, oldNews, followedTopics });

    if (newCount === 0) return;

    const title = newCount === 1
        ? `New update for ${topicName}`
        : `Updates in ${newCount} followed topics`;

    notify(title, {
        body: 'Click to see the latest stories.',
        tag: 'topic-update'
    });
}

export function TopicProvider({ children }) {
    const news = useNews();
    const [followedTopics, setFollowedTopics] = useState(currentTopics);
    const [retained, setRetained] = useState(() => readFollowingCache(localStore(), currentTopics()));
    const [remoteState, setRemoteState] = useState({});
    const [localBuzz, setLocalBuzz] = useState([]);
    const [localBuzzLoading, setLocalBuzzLoading] = useState(false);
    const [topicMessage, setTopicMessage] = useState('');
    const [clock, setClock] = useState(Date.now);
    const [, updateReadRevision] = useState(0);
    const topicsRef = useRef(followedTopics);
    const requests = useRef(new Map());
    const buzzRead = useRef({ checkedAt: 0, request: null });
    const requestLifetime = useRef(null);

    const localNews = useMemo(() => ({
        ...(news?.newsData || EMPTY_NEWS), retainedBuzz: localBuzz,
    }), [news?.newsData, localBuzz]);
    const projection = useMemo(() => projectFollowing(
        followedTopics, localNews, retained, Math.max(clock, news?.lastFetch || 0)
    ), [followedTopics, localNews, news?.lastFetch, retained, clock]);

    // Buzz is another existing same-origin publication, not a wider search.
    // Read it once on the Following route (never on app startup elsewhere),
    // so entertainment topics can match news already collected by the app.
    const loadExistingBuzz = useCallback((force = false) => {
        const read = buzzRead.current;
        if (read.request) return read.request;
        if (!force && Date.now() - read.checkedAt < BUZZ_REUSE_MS) return Promise.resolve();
        setLocalBuzzLoading(true);
        read.request = import('../adapters/buzzRetentionFetcher.js')
            .then(({ loadBuzzRetainedSnapshot }) => loadBuzzRetainedSnapshot())
            .then(result => {
                if (!result.ok) return;
                read.checkedAt = Date.now();
                setLocalBuzz(result.items || []);
                setClock(read.checkedAt);
            })
            .catch(() => {}) // Sections and saved matches remain available.
            .finally(() => { read.request = null; setLocalBuzzLoading(false); });
        return read.request;
    }, []);

    const syncTopics = useCallback(() => {
        const topics = currentTopics();
        topicsRef.current = topics;
        setFollowedTopics(topics);
    }, []);

    useEffect(() => {
        const lifetime = {};
        requestLifetime.current = lifetime;
        const onStorage = event => {
            if (event.key === 'dailyEventAI_settings') {
                syncTopics();
                updateReadRevision(value => value + 1);
            }
        };
        const onFocus = () => {
            setClock(Date.now());
            updateReadRevision(value => value + 1);
        };
        const interval = setInterval(onFocus, 60_000);
        const pending = requests.current;
        window.addEventListener('storage', onStorage);
        window.addEventListener('focus', onFocus);
        return () => {
            if (requestLifetime.current === lifetime) requestLifetime.current = null;
            for (const request of pending.values()) request.controller.abort();
            pending.clear();
            clearInterval(interval);
            window.removeEventListener('storage', onStorage);
            window.removeEventListener('focus', onFocus);
        };
    }, [syncTopics]);

    const cachedView = useMemo(() => Object.fromEntries(followedTopics.flatMap(topic => {
        const articles = projection.topicNews[topic.id];
        if (!articles?.length) return [];
        return [[topic.id, { signature: topicSignature(topic), checkedAt: clock, articles }]];
    })), [followedTopics, projection, clock]);

    useEffect(() => {
        const store = localStore();
        const previous = readFollowingCache(store, followedTopics);
        // Merge only valid, still-followed results and keep the original dates.
        const combined = Object.fromEntries(followedTopics.flatMap(topic => {
            const latest = cachedView[topic.id];
            const older = previous[topic.id];
            if (!latest && !older) return [];
            return [[topic.id, {
                signature: topicSignature(topic),
                articles: normalizeFollowingFeed([
                    ...(latest?.articles || []), ...(older?.articles || []),
                ], topic, Math.max(clock, news?.lastFetch || 0), true),
                checkedAt: latest?.checkedAt || older?.checkedAt,
            }]];
        }));
        writeFollowingCache(store, combined);
    }, [cachedView, followedTopics, clock, news?.lastFetch]);

    const previousUpdates = useRef(null);
    useEffect(() => {
        if (news?.loading && !news?.lastFetch) return;
        const previous = previousUpdates.current;
        previousUpdates.current = projection.topicNews;
        if (previous && getSettings().topicNotifications !== false) {
            notifyTopicUpdates({ newNews: projection.topicNews, oldNews: previous, followedTopics });
        }
    }, [projection.topicNews, followedTopics, news?.loading, news?.lastFetch]);

    const refreshTopics = async () => {
        setClock(Date.now());
        if (!news?.refreshNews) return;
        try {
            const [result] = await Promise.all([
                news.refreshNews(null, { force: true, reason: 'following-refresh' }),
                loadExistingBuzz(true),
            ]);
            setTopicMessage(result?.ok === false ? 'News sources could not refresh. Keeping available matches.' : '');
        } catch {
            setTopicMessage('News sources could not refresh. Keeping available matches.');
        } finally {
            setClock(Date.now());
        }
    };

    const refreshTopic = id => {
        const topic = topicsRef.current.find(t => t.id === id);
        if (!topic || !requestLifetime.current) return Promise.resolve();
        const signature = topicSignature(topic);
        const existing = requests.current.get(id);
        if (existing?.signature === signature) return existing.promise;
        if (requests.current.size >= 3) {
            setTopicMessage('Wait for the current topic checks before starting another.');
            return Promise.resolve();
        }
        const lifetime = requestLifetime.current;
        const isCurrent = () => requestLifetime.current === lifetime
            && requests.current.get(id) === request
            && topicsRef.current.some(t => t.id === id && topicSignature(t) === signature);
        setRemoteState(state => ({ ...state, [id]: { status: 'checking' } }));
        const controller = new AbortController();
        const request = { signature, controller, promise: null };
        request.promise = withTimeout(fetchTopicNews(topic, { recordCheck: false, signal: controller.signal }), 8500, { abortController: controller })
            .then(result => {
                if (!isCurrent()) return;
                if (!result.ok) throw new Error(result.error || 'Topic lookup failed');
                const checkedAt = Date.now();
                const articles = normalizeFollowingFeed(result.data, topic, checkedAt);
                if (articles.length) {
                    setRetained(state => ({
                        ...state, [id]: { signature, articles, checkedAt },
                    }));
                }
                setRemoteState(state => ({ ...state, [id]: { status: articles.length ? 'ready' : 'empty', checkedAt } }));
                setClock(checkedAt);
            })
            .catch(() => {
                if (isCurrent()) {
                    setRemoteState(state => ({ ...state, [id]: { status: 'failed', checkedAt: Date.now() } }));
                }
            })
            .finally(() => {
                if (requests.current.get(id) === request) requests.current.delete(id);
            });
        requests.current.set(id, request);
        return request.promise;
    };

    const addTopic = topic => {
        const normalizedTopic = normalizeTopic(topic);
        if (!getTopicKey(normalizedTopic)) {
            setTopicMessage('Enter a topic name or phrase.');
            return { ok: false, reason: 'invalid-topic' };
        }
        const existingTopics = currentTopics();
        if (isDuplicateTopic(existingTopics, normalizedTopic)) {
            setTopicMessage(`Already following “${normalizedTopic.name}”.`);
            return { ok: false, reason: 'duplicate-topic' };
        }
        const result = addFollowedTopic(normalizedTopic);
        if (!result.ok) {
            setTopicMessage(result.error || 'This device could not save the topic.');
            return result;
        }
        syncTopics();
        setTopicMessage(`Now following “${normalizedTopic.name}”.`);
        return result;
    };

    const removeTopic = id => {
        const result = removeFollowedTopic(id);
        if (!result.ok) {
            setTopicMessage(result.error || 'This device could not remove the topic.');
            return result;
        }
        requests.current.get(id)?.controller.abort();
        requests.current.delete(id);
        syncTopics();
        setRetained(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)));
        setRemoteState(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)));
        setTopicMessage('Topic unfollowed.');
        return result;
    };

    const addToHistory = article => {
        const result = addReadArticle(article);
        if (!result.ok) setTopicMessage(result.error || 'This device could not save reading history.');
        updateReadRevision(value => value + 1);
        return result;
    };

    return (
        <TopicContext.Provider value={{
            followedTopics, ...projection, remoteState, topicMessage,
            newsLoading: Boolean(news?.loading || localBuzzLoading), newsError: news?.errors?.authority || null,
            suggestions: FOLLOWING_STARTERS.filter(suggestion => !isDuplicateTopic(followedTopics, suggestion)),
            addTopic, removeTopic, refreshTopics, refreshTopic, addToHistory, loadExistingBuzz,
            isRead: isArticleRead, clearTopicMessage: () => setTopicMessage(''),
            previewTopic: (query, timeRange) => projectFollowing(
                [{ ...normalizeTopic({ query, options: { timeRange } }), id: 'preview' }], localNews, {}, clock
            ).updates
        }}>
            {children}
        </TopicContext.Provider>
    );
}

export function useTopics() {
    return useContext(TopicContext);
}
