/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useState, useEffect, useContext, useRef, useMemo, useCallback } from 'react';
import { getSettings, addFollowedTopic, removeFollowedTopic, addReadArticle, isArticleRead } from '../utils/storage.js';
import { fetchTopicNews } from '../services/topicService.js';
import {beginOperation} from '../data/diagnosticsStore.js';
import {topicScopes} from '../data/observability/topicScopes.js';
import {scopeRoster} from '../data/observability/scopeRoster.js';
import { requestNotificationPermission, sendNotification } from '../utils/notifications.js';
import { loadCivicPublicationById } from '../features/civic/useCivicNotices.js';
import { fetchFollowingPublishedFeeds } from '../services/followingPublishedFeeds.js';
import { useNews } from './NewsContext.jsx';
import { withTimeout } from '../utils/withTimeout.js';
import { inferTopicCountryEdition } from '../utils/topicCountryInference.js';
import {
    followingText, followingRevision, topicSignature, normalizeFollowingFeed, projectFollowing, sameFollowingStory,
    readFollowingCache, writeFollowingCache, FOLLOWING_STARTERS, FOLLOWING_CACHE_KEY
} from '../services/followingDesk.js';
import {
    FOLLOWING_WATCH_INTERVAL_MS, FOLLOWING_ALERTS_KEY, claimFollowingNotices,
    mergeFollowingLedger, readFollowingNotices,
} from '../services/followingWatch.js';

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
    const rosterOwner=useRef({});
    useEffect(()=>{try{scopeRoster.update('following',topicScopes.reconcile(followedTopics),rosterOwner.current);}catch{/* advisory */}},[followedTopics]);
    useEffect(()=>{const owner=rosterOwner.current;return()=>{scopeRoster.release('following',owner);topicScopes.reconcile([]);};},[]);
    const [retained, setRetained] = useState(() => readFollowingCache(localStore(), currentTopics()));
    const [remoteState, setRemoteState] = useState({});
    const [localBuzz, setLocalBuzz] = useState([]);
    const [publishedLocalCivic, setPublishedLocalCivic] = useState([]);
    const [publishedLoading, setPublishedLoading] = useState(false);
    const [lastPublishedCheck, setLastPublishedCheck] = useState(0);
    const refreshPublished = useRef(null);
    const [localBuzzLoading, setLocalBuzzLoading] = useState(false);
    const [lastBuzzCheck, setLastBuzzCheck] = useState(0);
    const [alertsOn, setAlertsOn] = useState(() => {
        try { return localStore()?.getItem(FOLLOWING_ALERTS_KEY) === '1'; } catch { return false; }
    });
    const [alertsBusy, setAlertsBusy] = useState(false);
    const [initialNoticeBook] = useState(() => readFollowingNotices(localStore()));
    const noticeMemory = useRef(initialNoticeBook);
    const [topicMessage, setTopicMessage] = useState('');
    const [clock, setClock] = useState(Date.now);
    const [readSettings, setReadSettings] = useState(getSettings);
    const topicsRef = useRef(followedTopics);
    const requests = useRef(new Map());
    const buzzRead = useRef({ checkedAt: 0, request: null });
    const requestLifetime = useRef(null);

    const localNews = useMemo(() => ({
        ...(news?.newsData || EMPTY_NEWS), retainedBuzz: localBuzz, publishedLocalCivic,
    }), [news?.newsData, localBuzz, publishedLocalCivic]);
    const projection = useMemo(() => projectFollowing(
        followedTopics, localNews, retained, Math.max(clock, news?.lastFetch || 0)
    ), [followedTopics, localNews, news?.lastFetch, retained, clock]);

    // Buzz is another existing same-origin publication, not a wider search.
    // Keep it current for active follows on every app route; the request is
    // shared and does not send topic text anywhere.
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
                setLastBuzzCheck(read.checkedAt);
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
        try{scopeRoster.update('following',topicScopes.reconcile(topics),rosterOwner.current);}catch{/* advisory */}
    }, []);

    useEffect(() => {
        const lifetime = {};
        requestLifetime.current = lifetime;
        const onStorage = event => {
            if (event.key === 'dailyEventAI_settings') {
                syncTopics();
                setReadSettings(getSettings());
            }
            if (event.key === FOLLOWING_CACHE_KEY) {
                const now = Date.now();
                const saved = readFollowingCache(localStore(), topicsRef.current, now);
                setRetained(prior => mergeFollowingLedger(topicsRef.current, prior, saved, now));
            }
            if (event.key === FOLLOWING_ALERTS_KEY) setAlertsOn(event.newValue === '1');
        };
        const onFocus = () => {
            setClock(Date.now());
            setReadSettings(getSettings());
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

    const hasSubscriptions = followedTopics.length > 0;
    useEffect(() => {
        if (!hasSubscriptions) return undefined;
        const controller=new AbortController();
        let inFlight=null, lastStarted=0;
        const runPublished = (force=false) => {
            if (navigator.onLine === false || (!force&&document.visibilityState === 'hidden')) return Promise.resolve();
            if(inFlight)return inFlight;
            if(!force&&lastStarted&&Date.now()-lastStarted<FOLLOWING_WATCH_INTERVAL_MS)return Promise.resolve();
            lastStarted=Date.now();
            inFlight=Promise.resolve().then(()=>{
                if(controller.signal.aborted)return [];
                setPublishedLoading(true);
                return fetchFollowingPublishedFeeds({loadCivic:loadCivicPublicationById,signal:controller.signal,force});
            }).then(items=>{
                if(controller.signal.aborted||!topicsRef.current.length||!items.length)return;
                // Existing Following retention keeps eligible results if a later feed omits them.
                const checkedAt=Date.now();
                setPublishedLocalCivic(items);
                setLastPublishedCheck(checkedAt);
                setClock(checkedAt);
            }).catch(()=>{}).finally(()=>{
                inFlight=null;
                if(!controller.signal.aborted)setPublishedLoading(false);
            });
            return inFlight;
        };
        refreshPublished.current=runPublished;
        const tick = () => {
            if (navigator.onLine === false || document.visibilityState === 'hidden') return;
            void loadExistingBuzz();
            void runPublished();
        };
        // Sections already has an app-wide boot/resume/interval refresh. Do
        // not start a duplicate Sections loop just for Following.
        tick();
        const interval = setInterval(tick, FOLLOWING_WATCH_INTERVAL_MS);
        document.addEventListener('visibilitychange', tick);
        window.addEventListener('focus', tick);
        window.addEventListener('online', tick);
        return () => {
            controller.abort();
            if(refreshPublished.current===runPublished)refreshPublished.current=null;
            clearInterval(interval);
            document.removeEventListener('visibilitychange', tick);
            window.removeEventListener('focus', tick);
            window.removeEventListener('online', tick);
        };
    }, [hasSubscriptions, loadExistingBuzz]);

    const observationTime = Math.max(clock, news?.lastFetch || 0);
    const incoming = useMemo(() => projectFollowing(
        followedTopics, localNews, EMPTY_NEWS, observationTime
    ).topicNews, [followedTopics, localNews, observationTime]);

    useEffect(() => {
        // Retain in memory as well as storage: a later snapshot may omit a
        // still-eligible article even while the same page remains mounted.
        setRetained(prior => mergeFollowingLedger(followedTopics, prior, incoming, observationTime));
    }, [followedTopics, incoming, observationTime]);

    useEffect(() => {
        const store = localStore();
        const topics = topicsRef.current;
        const onDisk = readFollowingCache(store, topics, observationTime);
        const combined = mergeFollowingLedger(topics, onDisk, retained, observationTime);
        if (combined !== onDisk || Object.keys(combined).length === 0) writeFollowingCache(store, combined);
    }, [retained, observationTime]);

    useEffect(() => {
        let canceled = false;
        const claim = () => {
            if (canceled || !requestLifetime.current) return;
            const { book, fresh } = claimFollowingNotices(localStore(), noticeMemory.current,
                topicsRef.current, projection.updates, Date.now(), sameFollowingStory);
            noticeMemory.current = book;
            if (fresh.length && alertsOn &&
                typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                sendNotification(fresh.length === 1 ? 'New story in Following' : `${fresh.length} new stories in Following`, {
                    body: 'Open NewsnWeather to see your updates.', tag: 'newsapp-following', data: { newsnweatherFollowing: true },
                    requireInteraction: false,
                });
            }
        };
        // When supported, one tab claims each update before any tab alerts.
        if (navigator.locks?.request) navigator.locks.request('newsapp-following-notices', claim).catch(() => {});
        else claim();
        return () => { canceled = true; };
    }, [projection.updates, followedTopics, alertsOn]);

    const setBrowserAlerts = async () => {
        if (alertsBusy) return;
        setAlertsBusy(true);
        try {
            const next = !alertsOn;
            if (next && !await requestNotificationPermission()) {
                setTopicMessage('Browser alerts are unavailable or blocked. New stories still appear in Following.');
                return;
            }
            try { localStore()?.setItem(FOLLOWING_ALERTS_KEY, next ? '1' : '0'); } catch { /* session only */ }
            setAlertsOn(next);
            setTopicMessage(next ? 'Browser alerts are on while NewsnWeather is open.' : 'Following browser alerts are off.');
        } catch {
            setTopicMessage('Browser alerts are unavailable. New stories still appear in Following.');
        } finally {
            setAlertsBusy(false);
        }
    };

    const refreshTopics = async () => {
        setClock(Date.now());
        try {
            const [result] = await Promise.all([
                news?.refreshNews?.(null, { force: true, reason: 'following-refresh' }),
                loadExistingBuzz(true),
                refreshPublished.current?.(true),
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
        const scopeId=topicScopes.get(id);
        const finish=scopeId?beginOperation({moduleId:'following',operation:'topic-lookup',scopeId,stage:'acquisition'}):()=>null;
        request.promise = withTimeout(fetchTopicNews(topic, { recordCheck: false, signal: controller.signal }), 8500, { abortController: controller })
            .then(result => {
                if (!isCurrent()) {finish({outcome:'superseded',reasonCodes:['APP-10']});return;}
                if (!result.ok) throw new Error(result.error || 'Topic lookup failed');
                const checkedAt = Date.now();
                const articles = normalizeFollowingFeed(result.data, topic, checkedAt);
                if (articles.length) {
                    setRetained(state => mergeFollowingLedger(topicsRef.current, state,
                        { [id]: { signature, articles, checkedAt } }, checkedAt));
                }
                finish({outcome:articles.length?'success':'empty',usable:true,reasonCodes:articles.length?[]:['DATA-14']});
                setRemoteState(state => ({ ...state, [id]: { status: articles.length ? 'ready' : 'empty', checkedAt } }));
                setClock(checkedAt);
            })
            .catch(() => {
                if (isCurrent()) {
                    finish({outcome:'failed',usable:false,reasonCodes:[controller.signal.aborted?'FEED-10':'FEED-09']});
                    setRemoteState(state => ({ ...state, [id]: { status: 'failed', checkedAt: Date.now() } }));
                }else{finish({outcome:'superseded',reasonCodes:['APP-10']});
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
        const revision=followingRevision(article);
        // Reading the original article's URL must not mark a later Civic
        // amendment as read. Keep the ordinary news identity contract intact.
        const result = addReadArticle(revision
            ? {...article,id:'civic-updated:'+revision,url:undefined,link:undefined}
            : article);
        if (!result.ok) setTopicMessage(result.error || 'This device could not save reading history.');
        setReadSettings(getSettings());
        return result;
    };

    const isFollowingRead = article => {
        const revision=followingRevision(article);
        if(revision)return isArticleRead('civic-updated:'+revision,readSettings);
        return isArticleRead(article, readSettings) ||
        (article.storyAliases || []).some(key => {
            const url = key.startsWith('url:') ? key.slice(4) : '';
            return /^https?:\/\//.test(url) && isArticleRead({ ...article, url }, readSettings);
        });
    };
    const unreadCount = projection.updates.filter(article => !isFollowingRead(article)).length;
    return (
        <TopicContext.Provider value={{
            followedTopics, ...projection, remoteState, topicMessage, unreadCount, alertsOn, alertsBusy, setBrowserAlerts,
            lastCheckedAt: Math.max(news?.lastFetch || 0, lastBuzzCheck, lastPublishedCheck),
            newsLoading: Boolean(news?.loading || localBuzzLoading || hasSubscriptions&&publishedLoading), newsError: news?.errors?.authority || null,
            suggestions: FOLLOWING_STARTERS.filter(suggestion => !isDuplicateTopic(followedTopics, suggestion)),
            addTopic, removeTopic, refreshTopics, refreshTopic, addToHistory, loadExistingBuzz,
            isRead: isFollowingRead, clearTopicMessage: () => setTopicMessage(''),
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
