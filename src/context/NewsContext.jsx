import {subscribePublicationPaths,publicationFingerprint} from '../utils/publicationEdition.js';
import { evaluateBreakingRows } from '../services/breakingNewsIntelligence.js';
import { expandNewsEvidenceRows } from '../services/newsClusterEvidence.js';
import {inheritResultTrace} from '../data/observability/resultTrace.js';
/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { load as loadSectionsDataset } from '../data/datasets/sectionsDataset.js';
import { getSettings, incrementViewCount } from '../utils/storage';
import { newsIdentityKey } from '../services/newsStoryIdentity.js';
import { useSettings } from './SettingsContext';
import { APP_SECTION_IDS, loadAppSections, sectionPreferenceKey, sectionAcquisitionVersion } from '../data/orchestrator/appSectionsRequest.js';
import { beginOperation, recordDiagnostic } from '../data/diagnosticsStore.js';
import { readSectionReloadCache, reconcileSectionRefresh, writeSectionReloadCache, fingerprintPreference } from '../services/sectionRefreshState.js';
import { filterEligibleSectionItems } from '../services/rssAggregator.js';
import { isTopStoryTimeEligible } from '../services/topStories/topStoriesSignals.js';
import { getTopStoriesPolicy } from '../services/topStories/topStoriesPolicy.js';
import { runFullAudit } from '../utils/newsAudit';
import { getRuntimeCapabilities } from '../runtime/runtimeCapabilities';
import { loadBreakingDelivery } from '../adapters/breakingSnapshotFetcher';
import { breakingProducerEvidence } from '../data/observability/breakingEvidence.js';
import { mergeBreakingNews, breakingTimestamp } from '../services/breakingNewsService';
import { FRESHNESS_PREFERENCE_EVENT, readFreshnessPreference } from '../utils/freshnessPreferences.js';
import { isCloudflareSectionsUnavailable } from '../utils/fetchMode.js';

const NewsContext = createContext();

const SECTION_IDS = APP_SECTION_IDS;

const RESUME_SYNC_MIN_AGE_MS = 60 * 1000;

function asArray(value) {
    return Array.isArray(value) ? value : [];
}

function asRecord(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function projectSectionsEnvelope(envelope) {
    const data = asRecord(envelope?.data);
    const sections = asRecord(data.sections);
    return {
        ...sections,
        frontPage: asArray(data.frontPage),
    };
}

function hasRenderableNews(value) {
    const newsData = asRecord(value);
    if (asArray(newsData.frontPage).length > 0) return true;
    return SECTION_IDS.some(section => asArray(newsData[section]).length > 0);
}

function envelopeErrors(envelope) {
    const failures = asArray(envelope?.data?.failedSections);
    return Object.fromEntries(
        failures
            .filter(item => item?.section)
            .map(item => [item.section, item.error || 'section unavailable'])
    );
}

function deriveClientBreaking(newsData, now = Date.now()) {
    const rows = [...asArray(newsData?.frontPage), ...['world','india','chennai','trichy','local'].flatMap(section => asArray(newsData?.[section]))];
    const live = evaluateBreakingRows(expandNewsEvidenceRows(rows.filter(row=>!row?.sectionsReadingOnly)), now).items;
    // Preserve previously published explicit decisions on older snapshot formats;
    // current live rows are evaluated from original report evidence.
    return mergeBreakingNews(live, rows.filter(row=>row?._fromBreakingSnapshot), 8, now);
}

const REFRESH_LANES = ['frontPage', ...SECTION_IDS];

function sectionCacheStorage() {
    try { return globalThis.sessionStorage; } catch { return null; }
}

function retainableArticle(row, lane, now, settings) {
    const section = lane === 'frontPage' ? 'topStories' : lane;
    const expired = [row?.expiresAt, row?.expiryAt].some(value => value &&
        (typeof value === 'number' ? value : Date.parse(value)) <= now);
    return !expired && !/^(withdrawn|removed|expired|retracted)$/i.test(String(row?.status || '')) &&
        (lane !== 'frontPage' || isTopStoryTimeEligible(row, now, getTopStoriesPolicy())) &&
        filterEligibleSectionItems([row], section, settings, settings.newsSources, now).length > 0;
}

function readBootNews() {
    const settings = getSettings();
    return readSectionReloadCache(sectionCacheStorage(), sectionPreferenceKey(settings), {
        laneIds: REFRESH_LANES,
        isRetainable: (row, lane, now) => retainableArticle(row, lane, now, settings),
    });
}

export function NewsProvider({ children, autoSections = true }) {
    const { settingsVersion } = useSettings();
    const prevVersion = useRef(settingsVersion);
    const [bootNews] = useState(readBootNews);
    const newsDataRef = useRef(bootNews?.news || {});
    const refreshStatusRef = useRef(bootNews?.status || {});
    const envelopeRef = useRef(null);
    const inFlightRef = useRef(null);
    const queuedHardRefresh = useRef(null);
    const lastAttemptRef = useRef(0);
    const lastAttemptVersionRef = useRef(null);
    const seenStoryIds = useRef(new Set());

    const [envelope, setEnvelope] = useState(() => bootNews ? ({
        ok: true, datasetId: 'sections', source: 'cache', freshness: 'stale',
        data: { refreshStatus: bootNews.status },
    }) : null);
    const [newsData, setNewsData] = useState(() => bootNews?.news || {});
    const [snapshotBreaking, setSnapshotBreaking] = useState([]);
    const snapshotBreakingRef = useRef([]);
    const [breakingObservedAt, setBreakingObservedAt] = useState(Date.now);
    const [loading, setLoading] = useState(autoSections);
    const [loadedSections, setLoadedSections] = useState([]);
    const [errors, setErrors] = useState({});
    const [lastFetch, setLastFetch] = useState(0);
    const [lastSyncReason, setLastSyncReason] = useState(null);
    const [auditResults, setAuditResults] = useState({});

    useEffect(() => {
        newsDataRef.current = newsData;
    }, [newsData]);

    const applyEnvelope = useCallback((nextEnvelope, reason) => {
        const projected = projectSectionsEnvelope(nextEnvelope);
        const nextErrors = envelopeErrors(nextEnvelope);
        const settings = getSettings();
        const summaries = asArray(nextEnvelope?.data?.summaries);
        const requested = nextEnvelope?.data?.loadedSections;
        const observed = new Set(['frontPage', ...(Array.isArray(requested)
            ? requested : nextEnvelope?.ok === false ? SECTION_IDS : Object.keys(projected))]);
        const failureByLane = new Map(summaries.filter(row => row.staleReason || row.ok === false)
            .map(row => [row.section, row.error || row.staleReason || 'section unavailable']));
        const totalFailure = nextEnvelope?.ok === false && !hasRenderableNews(projected);
        const { news, status } = reconcileSectionRefresh(newsDataRef.current, projected, {
            laneIds: REFRESH_LANES,
            observed,
            failureFor: lane => totalFailure ? nextEnvelope?.error || 'sections_refresh_empty' :
                nextErrors[lane] || (lane==='frontPage'?nextEnvelope?.data?.rankingError:null) || failureByLane.get(lane),
            isRetainable: (row, lane, now) => retainableArticle(row, lane, now, settings),
            previousStatus: refreshStatusRef.current,
        });
        const outcomes = Object.values(status);
        const retainedLastKnownGood = outcomes.some(row => row.state === 'retained');
        const hasSuccessfulLane = outcomes.some(row => row.state === 'updated' || row.state === 'unchanged');
        const { frontPage, ...sections } = news;
        const priorAuthority=envelopeRef.current?.data?.insightRankAuthority;
        const currentAuthority=nextEnvelope?.data?.insightRankAuthority;
        const retainedAuthority=status.frontPage?.state==='retained'&&priorAuthority?.preferenceFingerprint===fingerprintPreference(sectionPreferenceKey(settings))?priorAuthority:null;
        // When Main retains the last good edition, its Insight authority must
        // retain that same edition, not an older or empty incoming ranking.
        const appliedRankAuthority=status.frontPage?.state==='retained'?retainedAuthority:currentAuthority;
        const applied = {
            ...nextEnvelope,
            ...(!hasSuccessfulLane ? { ok: false, error: nextEnvelope?.error || 'sections_refresh_empty' } : {}),
            ...(retainedLastKnownGood ? { freshness: 'stale', retainedLastKnownGood: true } : {}),
            data: { ...nextEnvelope?.data, frontPage, sections, insightRankAuthority:appliedRankAuthority||null, refreshStatus: status },
        };
        inheritResultTrace(applied,nextEnvelope);
        refreshStatusRef.current = status;
        envelopeRef.current = applied;
        setEnvelope(applied);
        newsDataRef.current = news;
        setNewsData(news);
        setBreakingObservedAt(Date.now());
        setErrors(!hasSuccessfulLane ? { ...nextErrors, authority: applied.error } : nextErrors);
        setLoadedSections(SECTION_IDS.filter(section => observed.has(section)));

        if (hasSuccessfulLane) {
            const completedAt = Date.now();
            setLastFetch(completedAt);
            writeSectionReloadCache(sectionCacheStorage(), sectionPreferenceKey(settings), news, status, completedAt);
        }
        setLastSyncReason(reason);
        const appliedAt=Date.now();
        const publicationClocks=Object.fromEntries(summaries.filter(row=>row.snapshotRuntimeSummary?.publicationClocks).map(row=>[row.section,{...row.snapshotRuntimeSummary.publicationClocks,uiAppliedAt:['updated','unchanged'].includes(status[row.section]?.state)?appliedAt:null}]));
        recordDiagnostic({ datasetId: 'sections', event: 'sections.refresh_result',
            severity: retainedLastKnownGood || !hasSuccessfulLane ? 'warn' : 'info',
            message: 'Section refresh results', details: { statuses: status,publicationClocks } });
        return applied;
    }, []);

    const applySection = useCallback((summary) => {
        const settings=getSettings(),lane=summary.section;
        if(!SECTION_IDS.includes(lane)||settings.sections?.[lane]?.enabled===false)return;
        const previous=newsDataRef.current;
        const {news,status}=reconcileSectionRefresh(previous,{[lane]:summary.items},{
            laneIds:[lane],observed:new Set([lane]),
            failureFor:()=>summary.staleReason||(summary.ok===false?summary.error||'section unavailable':null),
            isRetainable:(row,section,now)=>retainableArticle(row,section,now,settings),
            previousStatus:refreshStatusRef.current,
        });
        const merged={...previous,...news};
        refreshStatusRef.current={...refreshStatusRef.current,...status};
        newsDataRef.current=merged;
        setNewsData(merged);
        setLoadedSections(old=>old.includes(lane)?old:[...old,lane]);
        // Do not publish a complete dataset receipt or update lastFetch yet.
        // Retain the original acquisition authority until final reconciliation.
    },[]);

    const recordStoryImpressions = useCallback((stories) => {
        const firstViews = [];
        for (const story of stories) {
            const key = newsIdentityKey(story);
            if (!key || seenStoryIds.current.has(key)) continue;
            seenStoryIds.current.add(key);
            firstViews.push(story);
        }
        if (firstViews.length) incrementViewCount(firstViews);
    }, []);

    const refreshNews = useCallback((specificSections = null, options = {}) => {
        const hard = options?.hard === true;
        const force = hard || options?.force !== false;
        const reason = options?.reason || (Array.isArray(specificSections) && specificSections.length > 0
            ? 'manual-section-refresh'
            : 'manual-refresh');

        const key = sectionPreferenceKey(getSettings()),version=sectionAcquisitionVersion();
        const stillCurrent=()=>key===sectionPreferenceKey(getSettings())&&version===sectionAcquisitionVersion();
        const start = () => {
            if (!stillCurrent()) return Promise.resolve({ ok: false, superseded: true });
            lastAttemptRef.current = Date.now();
            lastAttemptVersionRef.current = version;
            setLoading(true);
            const ownership={key,version,hard,request:null};
            inFlightRef.current=ownership;
            const request = loadAppSections(loadSectionsDataset, {
                forceRefresh: force,
                hardRefresh: hard,
                preferenceKey: key,
                onSection: summary=>{if(stillCurrent()&&inFlightRef.current===ownership)applySection(summary);},
            })
                .then(nextEnvelope => inFlightRef.current?.request===request && stillCurrent()
                    ? applyEnvelope(nextEnvelope, reason) : { ok: false, superseded: true })
                .catch(error => {
                    const message = error?.message || String(error);
                    return inFlightRef.current?.request===request && stillCurrent()
                        ? applyEnvelope({ ok: false, error: message }, reason) : { ok: false, superseded: true };
                })
                .finally(() => {
                    if (inFlightRef.current?.request !== request) return;
                    inFlightRef.current = null;
                    if (!queuedHardRefresh.current) setLoading(false);
                });
            ownership.request=request;
            return request;
        };

        const active = inFlightRef.current;
        if (!active || active.key !== key || active.version!==version) {
            queuedHardRefresh.current=null;
            return start();
        }
        if (!hard || active.hard) return active.request;
        // A pull during boot must cause a second, uncached acquisition, not
        // just attach a spinner to boot. Keep the old data visible meanwhile.
        if (!queuedHardRefresh.current) {
            let queued;
            const run = () => {
                if(queuedHardRefresh.current!==queued)return {ok:false,superseded:true};
                queuedHardRefresh.current = null;
                return start();
            };
            queued=active.request.then(run,run);
            queuedHardRefresh.current=queued;
        }
        return queuedHardRefresh.current;
    }, [applyEnvelope,applySection]);

    const loadSection = useCallback(async (section) => {
        if (asArray(newsDataRef.current?.[section]).length > 0) return envelopeRef.current;
        return refreshNews(null, { force: true, reason: `load-section:${section}` });
    }, [refreshNews]);

    useEffect(() => {
        if (!autoSections || lastFetch === 0) return undefined;

        const controller=new AbortController();
        let idle=null;
        const run=async()=>{
            if(controller.signal.aborted)return;
            try {
                const settings = getSettings();
                const results = await runFullAudit(newsDataRef.current, settings,{signal:controller.signal});
                if(!controller.signal.aborted)setAuditResults(prev => ({ ...prev, ...results }));
            } catch (err) {
                if(!controller.signal.aborted)console.error('[NewsContext] Audit failed:', err);
            }
        };
        const timer=setTimeout(()=>{
            if(typeof globalThis.requestIdleCallback==='function')idle=globalThis.requestIdleCallback(run,{timeout:15000});
            else void run();
        },3000);
        return()=>{controller.abort();clearTimeout(timer);if(idle!==null)globalThis.cancelIdleCallback?.(idle);};
    }, [lastFetch, autoSections]);

    useEffect(() => {
        if (prevVersion.current !== settingsVersion) {
            prevVersion.current = settingsVersion;
            if (autoSections) queueMicrotask(() => {
                refreshNews(null, { force: true, reason: 'settings-change' }).catch(() => {});
            });
        }
    }, [settingsVersion, refreshNews, autoSections]);

    useEffect(() => {
        let cancelled = false;
        let lastProducerAttempt = null;
        let breakingOwner=0;
        const BREAKING_POLL_MS = 4 * 60 * 1000;

        const pullBreaking = async () => {
            const owner=++breakingOwner,version=publicationFingerprint(['newsdata/breaking_latest.json']);
            const isCurrent=()=>!cancelled&&owner===breakingOwner&&version===publicationFingerprint(['newsdata/breaking_latest.json']);
            const finish = beginOperation({moduleId:'breaking',operation:'snapshot-delivery',stage:'acquisition'});
            try {
                const result = await loadBreakingDelivery({ force: true });
                if (!isCurrent()) { finish({outcome:'superseded'}); return; }
                const now = Date.now();
                const fallback = deriveClientBreaking(newsDataRef.current, now);
                const available = result.state !== 'unavailable';
                const usable = result.items.length > 0 || fallback.length > 0;
                // Transport failure is independent of producer heartbeat identity.
                finish(available
                    ? {outcome:'success',usable:true,coverage:'full',delivery:'primary'}
                    : {outcome:usable?'partial':'failed',usable,coverage:'unknown',
                       delivery:result.items.length?'retained':fallback.length?'fallback':'unknown',
                       reasonCodes:[result.failure==='schema'||result.failure==='parse'?'DATA-03':'FEED-01']});
                if (available) {
                    const attempt = breakingTimestamp(result.scan?.attemptedAt);
                    const identity = attempt > 0 && attempt <= now ? attempt : result.producerTimestamp || result.contentHash || 'legacy';
                    if (identity !== lastProducerAttempt) {
                        lastProducerAttempt = identity;
                        const producer = beginOperation({moduleId:'breaking',operation:'snapshot-acquisition',stage:'acquisition'});
                        producer(breakingProducerEvidence(result,now));
                    }
                }
                if (JSON.stringify(snapshotBreakingRef.current) !== JSON.stringify(result.items)) {
                    snapshotBreakingRef.current = result.items;
                    setSnapshotBreaking(result.items);
                    setBreakingObservedAt(now);
                }
            } catch (err) {
                finish({outcome:'failed',usable:false,reasonCodes:['FEED-01']});
                if (isCurrent()) {
                    console.warn('[NewsContext] breaking snapshot poll failed:', err?.message || err);
                }
            }
        };

        pullBreaking();
        const breakingTimer = setInterval(()=>{if(document.visibilityState!=='hidden')void pullBreaking();}, BREAKING_POLL_MS);
        const unsubscribe=subscribePublicationPaths(['newsdata/breaking_latest.json'],()=>void pullBreaking());

        return () => {
            cancelled = true;
            clearInterval(breakingTimer);unsubscribe();
        };
    }, []);

    useEffect(() => {
        if (!autoSections) return undefined;
        let active=true;
        queueMicrotask(() => {
            if(active) refreshNews(null, { force: true, reason: 'boot' }).catch(() => {});
        });

        const { isStaticHost } = getRuntimeCapabilities();
        const refreshIntervalMs = isStaticHost ? 15 * 60 * 1000 : 5 * 60 * 1000;
        let interval;
        const schedule=()=>{
            clearInterval(interval);
            const policy=readFreshnessPreference();
            const ms=policy.mode!=='existing'&&policy.minutes?policy.minutes*60000:refreshIntervalMs;
            interval=setInterval(()=>{
                if(document.visibilityState==='hidden'||navigator.onLine===false)return;
                refreshNews(null, { force: true, reason: 'interval' }).catch(()=>{});
            },ms);
        };
        schedule();window.addEventListener(FRESHNESS_PREFERENCE_EVENT,schedule);

        const recoveryInterval = setInterval(() => {
            if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
            if (isCloudflareSectionsUnavailable()) {
                refreshNews(null, { force: true, reason: 'cloudflare-recovery' }).catch(() => {});
            }
        }, RESUME_SYNC_MIN_AGE_MS);

        return () => {
            active=false;
            clearInterval(interval);
            window.removeEventListener(FRESHNESS_PREFERENCE_EVENT,schedule);
            clearInterval(recoveryInterval);
        };
    }, [refreshNews, autoSections]);

    useEffect(() => {
        if (!autoSections || typeof window === 'undefined' || typeof document === 'undefined') return undefined;

        const syncIfStale = (reason, force = false) => {
            if (document.visibilityState === 'hidden') return;
            const ageMs = Date.now() - lastAttemptRef.current;
            // A missed event while hidden (or during route subscription) must
            // not be suppressed by the previous edition's recent attempt.
            const changed = lastAttemptVersionRef.current !== sectionAcquisitionVersion();
            if (!changed && !force && lastAttemptRef.current > 0 && ageMs < RESUME_SYNC_MIN_AGE_MS) return;
            refreshNews(null, { force: true, hard: changed, reason }).catch(() => {});
        };

        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible') syncIfStale('visibility-resume');
        };
        const onPageShow = event => syncIfStale(event?.persisted ? 'pageshow-bfcache' : 'pageshow');
        const onOnline = () => syncIfStale('network-online', true);
        const onPublicationPreference = () => syncIfStale('publication-preference', true);

        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('pageshow', onPageShow);
        window.addEventListener('online', onOnline);
        window.addEventListener(FRESHNESS_PREFERENCE_EVENT,onPublicationPreference);
        const unsubscribe=subscribePublicationPaths(['newsdata/sections_latest.json'],()=>{if(document.visibilityState!=='hidden')void refreshNews(null,{hard:true,reason:'publication-edition'}).catch(()=>{});});

        return () => {
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('pageshow', onPageShow);
            window.removeEventListener('online', onOnline);
            window.removeEventListener(FRESHNESS_PREFERENCE_EVENT,onPublicationPreference);unsubscribe();
        };
    }, [refreshNews, autoSections]);

    // Retain a bounded candidate pool. Main owns the displayed list and expiry clock.
    const breakingNews = useMemo(() => mergeBreakingNews(
        autoSections?deriveClientBreaking(newsData, breakingObservedAt):[], snapshotBreaking, 8, breakingObservedAt
    ), [newsData, snapshotBreaking, breakingObservedAt,autoSections]);

    const value = useMemo(() => ({
        envelope,
        authority: envelope?.data?.authority || null,
        freshness: envelope?.freshness || null,
        newsData,
        loading,
        errors,
        refreshNews,
        recordStoryImpressions,
        breakingNews,
        snapshotBreaking,
        breakingObservedAt,
        lastFetch,
        lastSyncReason,
        loadSection,
        loadedSections,
        auditResults,
    }), [
        envelope,
        newsData,
        loading,
        errors,
        refreshNews,
        recordStoryImpressions,
        breakingNews,
        snapshotBreaking,
        breakingObservedAt,
        lastFetch,
        lastSyncReason,
        loadSection,
        loadedSections,
        auditResults,
    ]);

    return (
        <NewsContext.Provider value={value}>
            {children}
        </NewsContext.Provider>
    );
}

export function useNews() {
    return useContext(NewsContext);
}

export const __newsContextInternalsForTest = {
    SECTION_IDS,
    RESUME_SYNC_MIN_AGE_MS,
    projectSectionsEnvelope,
    hasRenderableNews,
    envelopeErrors,
    deriveClientBreaking,
};
