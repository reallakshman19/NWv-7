/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useState, useEffect, useContext, useRef, useMemo, useCallback } from 'react';
import { getSettings, addFollowedTopic, removeFollowedTopic, updateFollowedTopic, addReadArticle, isArticleRead } from '../utils/storage.js';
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

import { useFollowingStories } from './useFollowingStories.js';
import { searchedReports } from '../services/followingArchive.js';
import { catchUp, groupTopicStories, arrangeStories } from '../services/followingStories.js';
import { DEFAULT_QUIET, forgetTopics, isQuiet, planStoryAlerts } from '../services/followingStoryBook.js';
import { FOLLOWING_SEARCH_KEY, SEARCH_ON_RETURN, canSearchPrivately, dueTopics, readSearchState, recordSearch, writeSearchState } from '../services/followingSchedule.js';
import { loadTopicStore, searchFits, topicListText } from '../services/topicStore.js';

const QUIET_KEY = 'newsapp.following.quiet.v1';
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
const listOf = value => [...new Set((Array.isArray(value) ? value : []).map(item => String(item).replace(/["()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean))].slice(0, 8);
function readQuiet() {
    try { return { ...DEFAULT_QUIET, ...JSON.parse(localStore()?.getItem(QUIET_KEY) || '{}') }; } catch { return DEFAULT_QUIET; }
}
function normalizeTopic(topic) {
    const query = String(topic?.query || topic?.name || '').trim().slice(0, 140);
    const name = String(topic?.name || query).trim().slice(0, 100);
    return {
        name, query, icon: topic?.icon || '📰',
        options: { ...inferTopicCountryEdition(query), timeRange: '7d', ...(topic?.options || {}),
            ...(topic?.options?.includeTerms ? { includeTerms: listOf(topic.options.includeTerms) } : {}),
            ...(topic?.options?.excludeTerms ? { excludeTerms: listOf(topic.options.excludeTerms) } : {}) },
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
    const [localHub, setLocalHub] = useState([]);
    const [publishedLocalCivic, setPublishedLocalCivic] = useState([]);
    const [publishedLoading, setPublishedLoading] = useState(false);
    const [lastPublishedCheck, setLastPublishedCheck] = useState(0);
    const refreshPublished = useRef(null);
    const [topicStore, setTopicStore] = useState(null);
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
    const [search, setSearch] = useState(() => readSearchState(localStore()));
    const searchRef = useRef(search);
    const [quiet, setQuiet] = useState(readQuiet);
    const requests = useRef(new Map());
    const buzzRead = useRef({ checkedAt: 0, request: null });
    const requestLifetime = useRef(null);

    const localNews = useMemo(() => ({
        ...(news?.newsData || EMPTY_NEWS), retainedBuzz: localBuzz, retainedHub: localHub, publishedLocalCivic,
    }), [news?.newsData, localBuzz, localHub, publishedLocalCivic]);
    const projection = useMemo(() => projectFollowing(
        followedTopics, localNews, retained, Math.max(clock, news?.lastFetch || 0)
    ), [followedTopics, localNews, news?.lastFetch, retained, clock]);

    // Buzz and the Hub file are existing same-origin publications, not a wider search.
    // Keep it current for active follows on every app route; the request is
    // shared and does not send topic text anywhere.
    const loadExistingBuzz = useCallback((force = false) => {
        const read = buzzRead.current;
        if (read.request) return read.request;
        if (!force && Date.now() - read.checkedAt < BUZZ_REUSE_MS) return Promise.resolve();
        setLocalBuzzLoading(true);
        read.request = import('../adapters/buzzRetentionFetcher.js')
            .then(({ loadBuzzRetainedSnapshot, loadHubRetainedSnapshot }) => Promise.allSettled([loadBuzzRetainedSnapshot(), loadHubRetainedSnapshot()]))
            .then(results => {
                // Either file can fail alone; the other still counts.
                const [buzz, hub] = results.map(result => (result.value?.ok ? result.value.items || [] : null));
                if (!buzz && !hub) return;
                read.checkedAt = Date.now();
                if (buzz) setLocalBuzz(buzz);
                if (hub) setLocalHub(hub);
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
            if (event.key === FOLLOWING_SEARCH_KEY) { searchRef.current = readSearchState(localStore()); setSearch(searchRef.current); }
            if (event.key === QUIET_KEY) setQuiet(readQuiet());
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

    const isFollowingRead = useCallback(article => {
        const revision=followingRevision(article);
        if(revision)return isArticleRead('civic-updated:'+revision,readSettings);
        return isArticleRead(article, readSettings) ||
        (article.storyAliases || []).some(key => {
            const url = key.startsWith('url:') ? key.slice(4) : '';
            return /^https?:\/\//.test(url) && isArticleRead({ ...article, url }, readSettings);
        });
    }, [readSettings]);
    const { desks, stories, changeBook, addReports, visit, mark } = useFollowingStories({
        topics: followedTopics, newsData: localNews, retained, now: Math.max(clock, news?.lastFetch || 0), isRead: isFollowingRead, store: localStore,
    });
    const changeSearch = useCallback(change => {
        const next = change(readSearchState(localStore()));
        writeSearchState(localStore(), next);
        searchRef.current = next;
        setSearch(next);
    }, []);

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
        let storeRead=0;
        const runStore = (force=false) => {
            if(!force&&Date.now()-storeRead<SEARCH_ON_RETURN)return Promise.resolve();
            storeRead=Date.now();
            return withTimeout(loadTopicStore({signal:controller.signal}),12000).then(next=>{
                if(!controller.signal.aborted)setTopicStore(prior=>prior?.version===next?.version?prior:next);
            }).catch(()=>{}); // What was found earlier stays.
        };
        const runBoth = force => Promise.all([runPublished(force),runStore(force)]);
        refreshPublished.current=runBoth;
        const tick = () => {
            if (navigator.onLine === false || document.visibilityState === 'hidden') return;
            void loadExistingBuzz();
            void runPublished();
            void runStore();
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
            if(refreshPublished.current===runBoth)refreshPublished.current=null;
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
            const { book } = claimFollowingNotices(localStore(), noticeMemory.current,
                topicsRef.current, projection.updates, Date.now(), sameFollowingStory);
            noticeMemory.current = book;
            // Claimed whether or not it rings, so turning alerts on later or
            // leaving quiet hours never releases a backlog.
            const since = Object.fromEntries(Object.entries(book.topics).map(([id, row]) => [id, row.since]));
            let alerts = [];
            changeBook(saved => {
                const plan = planStoryAlerts(topicsRef.current, stories, saved, since, Date.now());
                alerts = plan.alerts;
                return plan.book;
            });
            if (alerts.length && alertsOn && !isQuiet(quiet) &&
                typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                const [{ topic, story, developing }] = alerts;
                sendNotification(alerts.length > 1 ? `${alerts.length} new stories in Following` : developing ? 'Developing story in Following' : 'New story in Following', {
                    body: alerts.length > 1 ? [...new Set(alerts.map(row => row.topic.name))].slice(0, 4).join(', ') : `${topic.name}: ${story.title}`,
                    tag: 'newsapp-following', data: { newsnweatherFollowing: true },
                    requireInteraction: false,
                });
            }
        };
        // When supported, one tab claims each update before any tab alerts.
        if (navigator.locks?.request) navigator.locks.request('newsapp-following-notices', claim).catch(() => {});
        else claim();
        return () => { canceled = true; };
    }, [projection.updates, stories, followedTopics, alertsOn, quiet, changeBook]);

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

    // Straight to the story archive: the short ledger compares every pair of
    // reports, and that many would hold up a phone.
    useEffect(() => {
        for (const topic of followedTopics) {
            if (topic.options?.paused) continue;
            const found = (topicStore?.found || []).filter(row => searchFits(row, topic)).flatMap(row => row.reports);
            if (found.length) addReports(topic.id, found, followedTopics);
        }
    }, [topicStore, followedTopics, addReports]);

    /** Null until the owner's list exists. A topic on it has a row; `at` is 0 until its first search. */
    const searchList = useMemo(() => topicStore && {
        text: topicListText(followedTopics),
        topics: Object.fromEntries(followedTopics.filter(topic => topicStore.listed.some(row => searchFits(row, topic)))
            .map(topic => [topic.id, { at: Math.max(0, ...topicStore.found.filter(row => searchFits(row, topic)).map(row => row.checkedAt)) }])),
    }, [topicStore, followedTopics]);

    const refreshTopic = (id, { auto = false } = {}) => {
        const topic = topicsRef.current.find(t => t.id === id);
        if (!topic || !requestLifetime.current) return Promise.resolve();
        const signature = topicSignature(topic);
        const existing = requests.current.get(id);
        if (existing?.signature === signature) return existing.promise;
        if (requests.current.size >= 3) {
            if (!auto) setTopicMessage('Wait for the current topic checks before starting another.');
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
                addReports(id, result.data, topicsRef.current);
                changeSearch(state => recordSearch(state, id, true, checkedAt));
                setRemoteState(state => ({ ...state, [id]: { status: articles.length ? 'ready' : 'empty', checkedAt } }));
                setClock(checkedAt);
            })
            .catch(() => {
                if (isCurrent()) {
                    finish({outcome:'failed',usable:false,reasonCodes:[controller.signal.aborted?'FEED-10':'FEED-09']});
                    changeSearch(state => recordSearch(state, id, false, Date.now()));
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

    const autoSearch = canSearchPrivately();
    const runSearch = useRef(null);
    useEffect(() => { runSearch.current = refreshTopic; });
    const [searching, setSearching] = useState(0);
    useEffect(() => {
        if (!autoSearch || !hasSubscriptions) return undefined;
        let stopped = false;
        const run = returning => {
            if (stopped || navigator.onLine === false || document.visibilityState === 'hidden') return;
            const running = requests.current.size;
            const due = dueTopics(searchRef.current, topicsRef.current, Date.now(), { returning, running }).filter(topic => !requests.current.has(topic.id));
            for (const topic of due) void Promise.resolve(runSearch.current?.(topic.id, { auto: true })).finally(() => { if (!stopped) setSearching(value => value + 1); });
        };
        const back = () => run(true);
        // Start a moment after the event so the page itself loads first.
        const first = setTimeout(back, 400);
        const timer = setInterval(() => run(false), 60_000);
        document.addEventListener('visibilitychange', back);
        window.addEventListener('online', back);
        return () => {
            stopped = true;
            clearTimeout(first);
            clearInterval(timer);
            document.removeEventListener('visibilitychange', back);
            window.removeEventListener('online', back);
        };
    }, [autoSearch, hasSubscriptions, followedTopics, search.informed, search.manual, searching]);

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

    const updateTopic = (id, change) => {
        const prior = topicsRef.current.find(topic => topic.id === id);
        if (!prior) return { ok: false, reason: 'not-found' };
        const next = normalizeTopic({ ...prior, ...change, options: { ...prior.options, ...change.options } });
        if (!getTopicKey(next)) return { ok: false, reason: 'invalid-topic' };
        if (isDuplicateTopic(currentTopics().filter(topic => topic.id !== id), next)) {
            setTopicMessage(`Already following “${next.name}”.`);
            return { ok: false, reason: 'duplicate-topic' };
        }
        const result = updateFollowedTopic(id, next);
        if (!result.ok) { setTopicMessage(result.error || 'This device could not save the topic.'); return result; }
        if (topicSignature({ ...next, id }) !== topicSignature(prior)) {
            requests.current.get(id)?.controller.abort();
            requests.current.delete(id);
            setRemoteState(state => Object.fromEntries(Object.entries(state).filter(([key]) => key !== id)));
            changeSearch(state => ({ ...state, topics: Object.fromEntries(Object.entries(state.topics).filter(([key]) => key !== id)) }));
        }
        syncTopics();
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
        changeBook(saved => forgetTopics(saved, topicsRef.current));
        changeSearch(state => ({ ...state, topics: Object.fromEntries(Object.entries(state.topics).filter(([key]) => key !== id)) }));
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

    /** Grouped results for a topic that is not followed yet. */
    const previewStories = (draft, found = []) => {
        const topic = { ...normalizeTopic(draft), id: 'preview' };
        const local = projectFollowing([topic], localNews, {}, clock).topicNews.preview;
        const reports = searchedReports([...found, ...local]);
        return { stories: arrangeStories(groupTopicStories(reports, topic)).all, reportCount: reports.length };
    };
    const searchDraft = async (draft, signal) => {
        const result = await fetchTopicNews({ ...normalizeTopic(draft), id: 'preview' }, { recordCheck: false, signal });
        return result?.ok ? result.data : null;
    };
    const changeQuiet = change => {
        const next = { ...quiet, ...change };
        try { localStore()?.setItem(QUIET_KEY, JSON.stringify(next)); } catch { /* session only */ }
        setQuiet(next);
    };
    const unreadCount = followedTopics.reduce((sum, topic) => sum + (topic.options?.paused ? 0 : desks[topic.id]?.unread || 0), 0);
    return (
        <TopicContext.Provider value={{
            followedTopics, ...projection, remoteState, topicMessage, unreadCount, alertsOn, alertsBusy, setBrowserAlerts,
            now: clock,
            lastCheckedAt: Math.max(news?.lastFetch || 0, lastBuzzCheck, lastPublishedCheck),
            newsLoading: Boolean(news?.loading || localBuzzLoading || hasSubscriptions&&publishedLoading), newsError: news?.errors?.authority || null,
            suggestions: FOLLOWING_STARTERS.filter(suggestion => !isDuplicateTopic(followedTopics, suggestion)),
            desks, visit, mark, quiet, changeQuiet, previewStories, searchDraft, autoSearch, searchState: search, searchList,
            confirmSearch: useManual => changeSearch(state => ({ ...state, informed: true, manual: useManual === true })),
            catchUp: span => catchUp(followedTopics, desks, { span, now: clock }),
            addTopic, updateTopic, removeTopic, refreshTopics, refreshTopic, addToHistory, loadExistingBuzz,
            isRead: isFollowingRead, clearTopicMessage: () => setTopicMessage('')
        }}>
            {children}
        </TopicContext.Provider>
    );
}

export function useTopics() {
    return useContext(TopicContext);
}
