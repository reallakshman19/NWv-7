import { getRuntimeCapabilities } from '../runtime/runtimeCapabilities.js';
import { notifyFollowedTopicsChanged } from './settingsEvents.js';
import {observeLocalOperation} from '../data/observability/localOperations.js';
import { hasLegacyNewsIdAmbiguity, newsUrl } from '../services/newsStoryIdentity.js';
import { normalizeHomeMode, normalizeHomeExecution, DEFAULT_TIMELINE_SETTINGS, normalizeTimelineSettings, normalizeNewspaperHomeSettings } from '../features/home/homeSettings.js';
import { DEFAULT_NEWS_SETTINGS, DEFAULT_NEWSPAPER_SETTINGS, resolveNewsAgeLimit } from '../config/settings_news.js';
import { DEFAULT_WEATHER_SETTINGS } from '../config/settings_weather.js';
import { DEFAULT_MARKET_SETTINGS, normalizeMarketSettings } from '../config/settings_market.js';
import { DEFAULT_HUB_SETTINGS, normalizeHubSettings } from '../config/hubCategories.js';
import { DEFAULT_UPAHEAD_SETTINGS } from '../config/settings_upahead.js';
import {
    makeStorageWriteFailure,
    safeSetJson,
} from '../data/safeStorage.js';

// Local Storage utility for settings persistence
import { isDevMobileViewForced } from '../hooks/useMediaQuery.js';

const STORAGE_KEYS = {
    SETTINGS: 'dailyEventAI_settings',
    LAST_REFRESH: 'dailyEventAI_lastRefresh',
    CACHED_DATA: 'dailyEventAI_cachedData',
    ARTICLE_VIEWS: 'dailyEventAI_articleViews'
};

const API_BASE = '/api';

const SETTINGS_SCHEMA_VERSION = 2;
const ADDITIVE_ARRAY_SETTING_PATHS = new Set([
    'sources.enabled',
    'highImpactKeywords',
]);
const RESERVED_SETTING_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSettingRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function migrateSettings(stored) {
    const version = stored?.schemaVersion || 1;
    const migrated = { ...stored };
    if (version < SETTINGS_SCHEMA_VERSION) {
        migrated.schemaVersion = SETTINGS_SCHEMA_VERSION;
    }
    if (stored.hideOlderThanHours == null && typeof stored.freshnessLimitHours === 'number') {
        migrated.hideOlderThanHours = resolveNewsAgeLimit(stored);
    }
    if (Number.isFinite(stored.storyDeduplication)) {
        migrated.storyDeduplication = { similarityThreshold: stored.storyDeduplication };
    }
    return migrated;
}

// Default settings - REDESIGNED SCHEMA

import {INSIGHT_READER_DEFAULTS,insightReaderSettings} from '../services/insightHistoryPolicy.js';

export const DEFAULT_SETTINGS = {
    insight: INSIGHT_READER_DEFAULTS,
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    uiMode: 'classic',
    homeExecution: 'adaptive',
    customSortTopStories: true,
    theme: 'dark',
    language: 'en',
    fontSize: 26,
    freshnessLimitHours: 36,
    hideOlderThanHours: DEFAULT_NEWS_SETTINGS.hideOlderThanHours,
    weatherFreshnessLimit: 4,
    strictFreshness: true,
    filteringMode: 'source',
    rankingMode: 'smart',
    boostLocalStories: false,
    storyDeduplication: {
        similarityThreshold: 0.82,
        secondarySimilarityThreshold: 0.58,
        tokenOverlapThreshold: 0.5,
        strongTokenOverlapThreshold: 0.52,
        minimumSharedTokens: 3,
        strongSharedTokens: 4,
        maxFingerprintTokens: 8,
        ignoredTokens: ['a','an','and','are','at','be','between','by','for','from','how','in','into','is','it','of','on','or','the','this','that','to','was','were','with','who','why','will','alert','analysis','breaking','coverage','details','exclusive','explainer','headline','highlights','latest','live','news','photos','preview','prediction','predictions','report','reports','story','today','todays','update','updates','video','watch','expected','likely','lineup','lineups','match','playing','win','winner','winners','xis','xi']
    },
    rankingWeights: { temporal: { weekendBoost: 2.0, entertainmentBoost: 2.5 }, geo: { cityMatch: 1.5, maxScore: 5.0 }, freshness: { decayHours: 26, maxBoost: 3.0 }, impact: { boost: 1.0, highImpactBoost: 2.5 }, visual: { videoBoost: 1.3, imageBoost: 1.15 }, sentiment: { positiveBoost: 0.5, negativeBoost: 0.3 }, keyword: { matchBoost: 2.0 }, source: { tier1Boost: 0.25, tier2Boost: 0.15, tier3Boost: 0.0 }, viewedPenalty: 0.4, trending: { threshold: 12.0 }, audit: { consensusThreshold: 2, anomalySigma: 2.0 } },
    buzzRankingWeights: { visual: { videoBoost: 2.0, imageBoost: 1.5 }, freshness: { decayHours: 12, maxBoost: 2.0 }, trending: { threshold: 10.0 } },
    buzz: {
        entertainment: { enabled: true, positiveKeywords: ['tamil','kollywood','hindi','bollywood','hollywood','ott','netflix','prime video','disney','hotstar'], positiveMultiplier: 2.0, negativeKeywords: ['gossip','rumour','dating','spotted'], negativeMultiplier: 2.0, filterThreshold: 0 },
        technology: { enabled: true, positiveKeywords: ['startup','ai','artificial intelligence','innovation','funding','launch','generative ai','llm'], positiveMultiplier: 2.0, negativeKeywords: ['rumour','leak','speculation'], negativeMultiplier: 2.0, filterThreshold: 0 },
        sports: { enabled: true, positiveKeywords: ['cricket','football','ipl','world cup','india vs','final','highlights'], positiveMultiplier: 2.0, negativeKeywords: ['opinion','blog'], negativeMultiplier: 2.0, filterThreshold: 0 }
    },
    // User additions to built-in section keywords. An empty list clears the additions.
    sectionKeywords: {},
    // Hub entertainment words the reader can edit. The full built-in list, and the
    // ambiguous words retired from it, live in config/hubCategories.js.
    buzzRegionKeywords: {
        tamil: [
            'vijay', 'ajith', 'rajini', 'dhanush', 'suriya', 'vikram', 'simbu',
            'siva karthikeyan', 'trisha', 'nayanthara', 'anirudh', 'ar rahman', 'kollywood',
            'thalapathy', 'thala', 'udhayanidhi', 'vetri maaran', 'lokesh', 'nelson',
            'jailer 2', 'leo movie', 'kanguva', 'indian 2', 'vettaiyan', 'viduthalai',
            'karthi', 'sethupathi', 'rajinikanth', 'kamal haasan', 'lokesh kanagaraj',
            'tamil cinema', 'tamil film', 'tamil movie', 'tamil actor', 'tamil actress',
            'vadivelu', 'yogi babu',
            'atlee', 'karthik subbaraj',
        ],
        hindi: [
            'shah rukh', 'srk', 'salman', 'aamir', 'ranbir', 'alia', 'deepika', 'ranveer',
            'kareena', 'akshay', 'bachchan', 'bollywood', 'hrithik', 'katrina', 'vicky kaushal',
            'karan johar', 'yrf', 'pathaan', 'jawan', 'tiger 3', 'dunki',
            'war 2', 'singham', 'amitabh', 'salman khan', 'aamir khan', 'akshay kumar',
            'kajol', 'mukerji', 'mukherjee', 'hindi cinema', 'hindi film', 'hindi movie',
            'hindi actor', 'hindi actress',
            'hombale films', 'dharma productions', 'excel entertainment',
            'bhojpuri', 'punjabi film',
        ],
        hollywood: [
            'oscar', 'grammy', 'emmy', 'golden globe', 'marvel', 'disney', 'warner bros',
            'tom cruise', 'dicaprio', 'nolan', 'avengers', 'spider-man', 'batman',
            'superman', 'taylor swift', 'beyonce', 'kim kardashian', 'kanye', 'justin bieber',
            'selena gomez', 'zendaya', 'hollywood', 'bad bunny', 'rihanna',
            'hollywood reporter', 'indiewire',
            'bruce willis', 'baywatch', 'lionsgate', 'game of thrones', 'house of the dragon',
            'emilia clarke', 'florence pugh', 'margot robbie', 'ryan reynolds',
            'chris hemsworth', 'chris evans', 'robert downey', 'scarlett johansson',
            'jennifer lawrence', 'anne hathaway', 'cate blanchett', 'meryl streep',
            'brad pitt', 'angelina jolie', 'johnny depp', 'keanu reeves',
            'euphoria', 'stranger things', 'last of us', 'yellowstone',
            'sony pictures', 'a24', 'columbia pictures',
        ],
        ott: [
            'netflix', 'prime video', 'amazon prime', 'hotstar', 'disney+', 'sonyliv',
            'zee5', 'hulu', 'apple tv', 'streaming', 'web series',
            'limited series', 'ott',
            'original series',
            'jiocinema', 'mxplayer', 'altbalaji',
        ],
    },
    weather: { ...DEFAULT_WEATHER_SETTINGS, models: { ecmwf: true, gfs: true, icon: true }, cities: ['chennai', 'trichy', 'muscat'], showHumidity: true, showWind: false },
    sections: { world: { enabled: true, count: 5 }, india: { enabled: true, count: 5 }, chennai: { enabled: true, count: 5 }, trichy: { enabled: true, count: 5 }, local: { enabled: true, count: 5 }, social: { enabled: true, count: 25 }, entertainment: { enabled: true, count: 5 }, business: { enabled: true, count: 5 }, technology: { enabled: true, count: 5 }, sports: { enabled: true, count: 5 } },
    newsSources: { bbc: true, reuters: true, ndtv: true, theHindu: true, toi: true, financialExpress: true, dtNext: true, omanObserver: true, moneyControl: true, variety: true, hollywoodReporter: true, bollywoodHungama: true, filmCompanion: true, indiaToday: true, timesOfOman: true },
    market: DEFAULT_MARKET_SETTINGS,
    sources: {
        enabled: [
            'ndtv', 'indianexpress', 'thehindu', 'news18',
            'moneycontrol', 'livemint', 'economictimes',
            'techcrunch', 'verge', 'wired',
            'espncricinfo', 'sportskeeda'
        ],
        customRssUrls: [],
        autoRefreshInterval: 30, // minutes
        backgroundSync: true
    },
    feedBlockedKeywords: [],
    highImpactKeywords: ['Budget', 'Election', 'Summit', 'Treaty', 'War', 'Crash', 'Landfall', 'Verdict', 'Resigns', 'Assassination'],
    upAhead: DEFAULT_UPAHEAD_SETTINGS,
    sectionOverrides: {},
    hub: DEFAULT_HUB_SETTINGS,
    timeline: DEFAULT_TIMELINE_SETTINGS,
    newspaper: DEFAULT_NEWSPAPER_SETTINGS,
    enableNewScoring: DEFAULT_NEWS_SETTINGS.enableNewScoring,
    enableProximityScoring: DEFAULT_NEWS_SETTINGS.enableProximityScoring,
    maxTopicPercent: DEFAULT_NEWS_SETTINGS.maxTopicPercent,
    maxGeoPercent: DEFAULT_NEWS_SETTINGS.maxGeoPercent,
    followedTopics: [],
    readingHistory: [],
    topicSuggestions: DEFAULT_NEWS_SETTINGS.topicSuggestions,
    enableCache: DEFAULT_NEWS_SETTINGS.enableCache,
    crawlerMode: DEFAULT_NEWS_SETTINGS.crawlerMode,
    debugLogs: false,
    showDebugConsole: true,
    lastUpdated: 0
};

export function getDefaultSettings() {
    let defaultFontSize = DEFAULT_SETTINGS.fontSize;
    if (typeof window !== 'undefined') {
        defaultFontSize = (window.innerWidth >= 1024 && !isDevMobileViewForced()) ? 18 : 26;
    }
    return { ...DEFAULT_SETTINGS, fontSize: defaultFontSize };
}

function normalizeSettings(stored) {
    const defaults = getDefaultSettings();
    if (!isSettingRecord(stored)) return defaults;
    const merged = deepMerge(defaults, migrateSettings(stored));
    merged.market = normalizeMarketSettings(merged.market);
    merged.insight = insightReaderSettings(merged.insight);
    merged.hub = normalizeHubSettings(merged.hub);
    merged.uiMode = normalizeHomeMode(merged.uiMode);
    merged.homeExecution = normalizeHomeExecution(merged.homeExecution);
    merged.timeline = normalizeTimelineSettings(merged.timeline);
    merged.newspaper = { ...merged.newspaper, ...normalizeNewspaperHomeSettings(merged.newspaper) };
    merged.hideOlderThanHours = resolveNewsAgeLimit({ hideOlderThanHours: merged.hideOlderThanHours });
    return merged;
}

export function getSettings() {
    try {
        if (typeof localStorage === 'undefined') {if(typeof window!=='undefined')observeLocalOperation('settings','preferences-read',false,'STORE-01',{coalesce:true});return getDefaultSettings();}
        const stored = localStorage.getItem(STORAGE_KEYS.SETTINGS);
        if (stored) {const settings=normalizeSettings(JSON.parse(stored));observeLocalOperation('settings','preferences-read',true,null,{coalesce:true});return settings;}
        observeLocalOperation('settings','preferences-read',true,null,{coalesce:true});
    } catch (error) {
        observeLocalOperation('settings','preferences-read',false,'STORE-01',{coalesce:true});
        console.error('Error reading settings:', error);
    }
    return getDefaultSettings();
}

export function saveSettings(settings, { syncRemote = true } = {}) {
    try {
        if (!isSettingRecord(settings)) return false;
        const settingsToSave = { ...normalizeSettings(settings), lastUpdated: Date.now() };
        if (!safeSetJson(STORAGE_KEYS.SETTINGS, settingsToSave)) {
            return false;
        }
        if (syncRemote && getRuntimeCapabilities().allowRemoteSettingsSync) {
            saveSettingsToApi(settingsToSave);
        }
        return true;
    } catch (error) {
        console.error('Error saving settings:', error);
        return false;
    }
}

async function saveSettingsToApi(settings) {
    try {
        const response = await fetch(`${API_BASE}/settings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) });
        if (!response.ok) {
            console.warn('Failed to save settings to API');
        }
        return response.ok;
    } catch (e) {
        console.warn('API save error:', e);
        return false;
    }
}

export async function fetchSettingsFromApi() {
    if (!getRuntimeCapabilities().allowRemoteSettingsSync) return null;
    try {
        const response = await fetch(`${API_BASE}/settings`);
        if (!response.ok) return null;
        return await response.json();
    } catch (e) {
        console.warn('API fetch error:', e);
        return null;
    }
}

export function acceptRemoteSettings(settings) {
    if (!isSettingRecord(settings) || !Number.isFinite(settings.lastUpdated)) return false;
    if (settings.lastUpdated <= getSettings().lastUpdated) return false;
    return safeSetJson(STORAGE_KEYS.SETTINGS, normalizeSettings(settings));
}

export function updateSetting(path, value) {
    const settings = getSettings();
    const keys = path.split('.');
    if (keys.some(key => !key || RESERVED_SETTING_KEYS.has(key))) return false;
    let obj = settings;
    for (let i = 0; i < keys.length - 1; i++) {
        obj[keys[i]] = { ...obj[keys[i]] };
        obj = obj[keys[i]];
    }
    obj[keys[keys.length - 1]] = value;
    return saveSettings(settings);
}

export function resetSettings() { return saveSettings(getDefaultSettings()); }

export function getLastRefresh(section) {
    try {
        const stored = localStorage.getItem(STORAGE_KEYS.LAST_REFRESH);
        if (stored) {
            const timestamps = JSON.parse(stored);
            if (timestamps[section]) {
                return new Date(timestamps[section]);
            }
        }
    } catch (error) {
        console.error('Error reading last refresh:', error);
    }
    return null;
}

export function setLastRefresh(section) {
    try {
        const stored = localStorage.getItem(STORAGE_KEYS.LAST_REFRESH);
        const timestamps = stored ? JSON.parse(stored) : {};
        timestamps[section] = new Date().toISOString();
        localStorage.setItem(STORAGE_KEYS.LAST_REFRESH, JSON.stringify(timestamps));
    } catch (error) {
        console.error('Error setting last refresh:', error);
    }
}

export function getTimeSinceRefresh(section = null) {
    try {
        const stored = localStorage.getItem(STORAGE_KEYS.LAST_REFRESH);
        if (!stored) return 'Never';
        const timestamps = JSON.parse(stored);
        let lastTime = null;
        if (section && timestamps[section]) {
            lastTime = new Date(timestamps[section]);
        } else {
            const times = Object.values(timestamps).map(t => new Date(t).getTime());
            if (times.length > 0) lastTime = new Date(Math.max(...times));
        }
        if (!lastTime) return 'Never';
        const now = new Date();
        const diffMs = now - lastTime;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        if (diffMins < 1) return 'Just now';
        if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
        if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
        return lastTime.toLocaleDateString();
    } catch {
        return 'Unknown';
    }
}

export function cacheData(section, data) {
    try {
        const stored = localStorage.getItem(STORAGE_KEYS.CACHED_DATA);
        const cache = stored ? JSON.parse(stored) : {};
        cache[section] = { data, timestamp: new Date().toISOString() };
        localStorage.setItem(STORAGE_KEYS.CACHED_DATA, JSON.stringify(cache));
    } catch (error) {
        console.error('Error caching data:', error);
    }
}

export function getCachedData(section, maxAgeMs = 30 * 60 * 1000) {
    try {
        const stored = localStorage.getItem(STORAGE_KEYS.CACHED_DATA);
        if (!stored) return null;
        const cache = JSON.parse(stored);
        if (!cache[section]) return null;
        const age = new Date() - new Date(cache[section].timestamp);
        if (age > maxAgeMs) return null;
        return cache[section].data;
    } catch (error) {
        console.error('Error reading cache:', error);
        return null;
    }
}

export function clearCache() {
    try {
        localStorage.removeItem(STORAGE_KEYS.CACHED_DATA);
        localStorage.removeItem(STORAGE_KEYS.LAST_REFRESH);
    } catch (error) {
        console.error('Error clearing cache:', error);
    }
}

function mergeAdditiveArray(defaultValues = [], storedValues = []) {
    return [...new Set([...(Array.isArray(defaultValues) ? defaultValues : []), ...storedValues])];
}

function deepMerge(target, source, path = []) {
    const result = { ...target };
    for (const [key, val] of Object.entries(source)) {
        if (RESERVED_SETTING_KEYS.has(key) || val == null) continue;
        if (typeof val === 'number' && !Number.isFinite(val)) continue;
        const fallback = Object.hasOwn(target, key) ? target[key] : undefined;
        if (fallback !== undefined && (
            typeof fallback !== typeof val || Array.isArray(fallback) !== Array.isArray(val)
        )) continue;
        const nextPath = [...path, key];
        const pathKey = nextPath.join('.');
        if (Array.isArray(val)) {
            result[key] = ADDITIVE_ARRAY_SETTING_PATHS.has(pathKey)
                ? mergeAdditiveArray(target[key], val)
                : val;
        } else if (isSettingRecord(val)) {
            result[key] = deepMerge(fallback || {}, val, nextPath);
        } else {
            result[key] = val;
        }
    }
    return result;
}

export function addFollowedTopic(topic) {
    const settings = getSettings();
    const followedTopics = Array.isArray(settings.followedTopics) ? settings.followedTopics : [];
    const nextTopic = { ...topic, id: `topic_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`, created: new Date().toISOString(), lastFetched: null };
    const nextSettings = {
        ...settings,
        followedTopics: [...followedTopics, nextTopic],
    };

    if (!saveSettings(nextSettings)) {
        return makeStorageWriteFailure(STORAGE_KEYS.SETTINGS);
    }

    notifyFollowedTopicsChanged();
    return { ok: true, topic: nextTopic };
}

export function removeFollowedTopic(topicId) {
    const settings = getSettings();
    const followedTopics = Array.isArray(settings.followedTopics) ? settings.followedTopics : [];
    const nextSettings = {
        ...settings,
        followedTopics: followedTopics.filter(t => t.id !== topicId),
    };

    if (!saveSettings(nextSettings)) {
        return makeStorageWriteFailure(STORAGE_KEYS.SETTINGS);
    }
    notifyFollowedTopicsChanged();
    return { ok: true };
}

export function updateFollowedTopic(topicId, change) {
    const settings = getSettings();
    const followedTopics = Array.isArray(settings.followedTopics) ? settings.followedTopics : [];
    if (!followedTopics.some(topic => topic.id === topicId)) return { ok: false, reason: 'not-found', error: 'Topic was not found' };
    const nextSettings = { ...settings, followedTopics: followedTopics.map(topic => (topic.id === topicId ? { ...topic, ...change, id: topic.id } : topic)) };
    if (!saveSettings(nextSettings)) return makeStorageWriteFailure(STORAGE_KEYS.SETTINGS);
    notifyFollowedTopicsChanged();
    return { ok: true };
}

export function updateTopicLastFetched(topicId) {
    const settings = getSettings();
    const followedTopics = Array.isArray(settings.followedTopics) ? settings.followedTopics : [];
    const topic = followedTopics.find(t => t.id === topicId);
    if (topic) {
        const nextSettings = {
            ...settings,
            followedTopics: followedTopics.map(item => (
                item.id === topicId
                    ? { ...item, lastFetched: new Date().toISOString() }
                    : item
            )),
        };

        if (!saveSettings(nextSettings)) {
            return makeStorageWriteFailure(STORAGE_KEYS.SETTINGS);
        }
        return { ok: true };
    }
    return { ok: false, reason: 'not-found', error: 'Topic was not found' };
}

function viewKey(article) {
    if (typeof article === 'string') return article;
    const url = newsUrl(article);
    return url ? 'news-url:' + url : article?.id;
}

function provenLegacyViewKey(article, views,history) {
    const url = newsUrl(article);
    const legacyId = article?.legacyId;
    if (!url || !legacyId || !Object.hasOwn(views, legacyId) || hasLegacyNewsIdAmbiguity(url)) return null;
    const matches = (history??getSettings().readingHistory).filter(entry => entry?.id === legacyId);
    return matches.length && matches.every(entry => newsUrl(entry) === url) ? legacyId : null;
}

export function incrementViewCount(articles) {
    if (!articles || articles.length === 0) return;
    try {
        const stored = localStorage.getItem(STORAGE_KEYS.ARTICLE_VIEWS);
        const views = stored ? JSON.parse(stored) : {};
        articles.forEach(article => {
            const key = viewKey(article);
            if (!key || RESERVED_SETTING_KEYS.has(key)) return;
            const legacy = provenLegacyViewKey(article, views);
            views[key] = (views[key] || 0) + (legacy ? views[legacy] : 0) + 1;
            if (legacy) delete views[legacy];
        });
        localStorage.setItem(STORAGE_KEYS.ARTICLE_VIEWS, JSON.stringify(views));
    } catch (e) {
        console.error('[Storage] Error incrementing views', e);
    }
}

export function createViewCountReader(){
    try{
        const stored=localStorage.getItem(STORAGE_KEYS.ARTICLE_VIEWS);
        const views=stored?JSON.parse(stored):{};
        const history=getSettings().readingHistory;
        return article=>{try{const legacy=provenLegacyViewKey(article,views,history);return (views[viewKey(article)]||0)+(legacy?views[legacy]:0);}catch{return 0;}};
    }catch{return()=>0;}
}
export function getViewCount(article) {
    try {
        const stored=localStorage.getItem(STORAGE_KEYS.ARTICLE_VIEWS);
        const views=stored?JSON.parse(stored):{};
        const legacy=provenLegacyViewKey(article,views);
        return (views[viewKey(article)]||0)+(legacy?views[legacy]:0);
    }catch{return 0;}
}

function isSameReadArticle(entry, article) {
    if (!entry) return false;
    if (typeof article === 'string') return entry.id === article;
    const url = newsUrl(article);
    const entryUrl = newsUrl(entry);
    if (url && entryUrl) return url === entryUrl;
    if (!url) return Boolean(article?.id && entry.id === article.id);
    if (entry.id === 'news-url:' + url) return true;
    // An old hash without a URL does not identify which semantic-query or
    // case-sensitive variant was read. Leave that record in history.
    if (hasLegacyNewsIdAmbiguity(url)) return false;
    const matchesId = entry.id === article.id || entry.id === article.legacyId;
    return Boolean(matchesId && entry.title && entry.title === article.title);
}

export function isArticleRead(article, settings = getSettings()) {
    if (typeof localStorage === 'undefined') return false;
    return settings.readingHistory?.some(entry => isSameReadArticle(entry, article)) || false;
}

export function addReadArticle(article) {
    if (!article || !article.title) return { ok: false, reason: 'invalid-article', error: 'Article is invalid' };
    const settings = getSettings();
    const history = Array.isArray(settings.readingHistory) ? settings.readingHistory : [];
    if (history.some(entry => isSameReadArticle(entry, article))) return { ok: true, skipped: true };
    const url = newsUrl(article);
    const nextHistory = [
        { id: article.id, ...(url ? { url } : {}), title: article.title, description: article.description || '', timestamp: Date.now() },
        ...history,
    ].slice(0, 50);
    const nextSettings = {
        ...settings,
        readingHistory: nextHistory,
    };

    if (!saveSettings(nextSettings)) {
        return makeStorageWriteFailure(STORAGE_KEYS.SETTINGS);
    }
    return { ok: true };
}

export function getSuggestedTopics() {
    const settings = getSettings();
    const history = settings.readingHistory || [];
    if (history.length === 0) return [];
    const text = history.map(h => `${h.title} ${h.description}`).join(' ').toLowerCase();
    const stopWords = ['the', 'and', 'in', 'of', 'to', 'a', 'is', 'for', 'on', 'with', 'at', 'from', 'by', 'an', 'be', 'as', 'it', 'has', 'that', 'are', 'was', 'will', 'says', 'said', 'after', 'over', 'new', 'more', 'about', 'can', 'top', 'best', 'india', 'news', 'update', 'latest', 'today', 'live'];
    const words = text.match(/\b[a-z]{4,}\b/g) || [];
    const counts = {};
    words.forEach(w => { if (!stopWords.includes(w)) counts[w] = (counts[w] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([word, count]) => ({ word: word.charAt(0).toUpperCase() + word.slice(1), count }));
}
