import { getRuntimeCapabilities } from "../runtime/runtimeCapabilities.js";
import {observeLocalOperation} from '../data/observability/localOperations.js';
import { toLocalDateKey } from './dateKey.js';
import { upAheadDateKey } from '../services/upAheadLifecycle.js';
import { sameSourceBackedPlannerEvent } from './plannerSourceAlias.js';
import { sameCivicPlanOccurrence } from '../features/civic/civicPlannerLinks.js';
import { recoverLegacyPlannerSeed, quarantineLegacyRemotePlan } from './plannerSeedRecovery.js';
import {
    makeStorageWriteFailure,
    safeGetJson,
    getSafeLocalStorage,
    safeSetJson,
} from '../data/safeStorage.js';

const PLANNER_KEY = 'upAhead_planner';
const BLACKLIST_KEY = 'upAhead_blacklist';
const REMOVED_KEY = 'upAhead_planner_removed_v1';
let planPostQueue = Promise.resolve();
let mutationVersion = 0;
const changedKeys = new Map();
const API_BASE = '/api';
const STATIC_BLACKLIST_URL = `${import.meta.env.BASE_URL || './'}data/blacklist.json`;

function isStaticHostRuntime() { return getRuntimeCapabilities().isStaticHost; }

function hash(value) {
    let h = 0;
    if (!value) return '0';
    for (let i = 0; i < value.length; i++) {
        h = (h << 5) - h + value.charCodeAt(i);
        h |= 0;
    }
    return h.toString();
}

function generateCanonicalId(title, dateStr) {
    const slug = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    return hash(`${slug}-${dateStr}`);
}

function normalizeDateKey(value) {
    if (!value) return 'nodate';
    return toLocalDateKey(value) || 'nodate';
}

function resolveOccurrenceDateKey(item, fallbackDate = null) {
    if (item && Object.hasOwn(item, 'eventDateKey') && item.eventDateKey === null) return 'nodate';
    const explicit = item?.eventDateKey ? upAheadDateKey(item) : null;
    return explicit || normalizeDateKey(item?.eventDate || item?.extractedDate || item?.date || item?.releaseDate || item?.planDate || fallbackDate);
}

// Saved-plan identity is not publisher/story identity. Explicit IDs win;
// legacy ambiguous records remain separate, including during read and sync.
function getItemKey(itemOrId) {
    if (typeof itemOrId === 'string') return itemOrId.trim();
    if (!itemOrId || typeof itemOrId !== 'object') return '';
    return String(itemOrId.savedPlanId || itemOrId.id || itemOrId.hiddenKey || itemOrId.canonicalId || '').trim();
}
function legacyKey(item, date) {
    return getItemKey(item) || `legacy:${generateCanonicalId(JSON.stringify(item), date)}`;
}
function occurrenceSlot(item, date) {
    return JSON.stringify([String(item.id || item.hiddenKey || item.canonicalId || legacyKey(item, date)), resolveOccurrenceDateKey(item, date), item.eventStartAt || '', item.locationCanonical || item.city || item.location || '']);
}
export function getSavedPlanIdentity(item, date) {
    return item?.savedPlanId || (item && `legacy:${occurrenceSlot(item, date)}`);
}
function durableKey(item, date) {
    return JSON.stringify([date, getSavedPlanIdentity(item, date)]);
}
function legacyDurableKey(item, date) { return JSON.stringify([date, `legacy:${occurrenceSlot(item,date)}`]); }
function markMutation(item,date) {
    const version = ++mutationVersion;
    changedKeys.set(durableKey(item,date),version);
    changedKeys.set(legacyDurableKey(item,date),version);
}
function normalizePlanItem(item, fallbackDate = null) {
    if (!item || typeof item !== 'object' || !item.title) return null;
    const eventDateKey = resolveOccurrenceDateKey(item, fallbackDate);
    const id = getItemKey(item) || globalThis.crypto?.randomUUID?.() || `manual-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    // A scoped occurrence key can be used as durable ID for explicit feed saves;
    // independently created manual records keep their own supplied ID.
    const savedPlanId = item.savedPlanId || item.occurrenceKey || id;
    return {
        ...item,
        id: item.id || id,
        savedPlanId,
        hiddenKey: item.hiddenKey || id,
        canonicalId: item.canonicalId || id,
        category: item.category || 'events',
        type: item.type || 'event',
        eventDateKey: eventDateKey === 'nodate' ? null : eventDateKey,
        eventDate: item.eventDate || (eventDateKey !== 'nodate' ? eventDateKey : null),
        locationCanonical: item.locationCanonical || item.location || '',
        sourceMode: item.sourceMode || 'live',
        state: item.state || 'saved',
        planDate: item.planDate || fallbackDate || (eventDateKey !== 'nodate' ? eventDateKey : null)
    };
}
function hasSimilarPlanItem(items, candidate, date) {
    return (items || []).some(existing => existing && (durableKey(existing, date) === durableKey(candidate, date)
        || (!existing.savedPlanId && occurrenceSlot(existing, date) === occurrenceSlot(candidate, date))
        || sameSourceBackedPlannerEvent(existing, candidate, date)));
}
function normalizeBlacklistData(list) { return Array.isArray(list) ? [...new Set(list.map(entry => typeof entry === 'string' ? entry.trim() : String(entry?.occurrenceKey || entry?.hiddenKey || getItemKey(entry))).filter(Boolean))] : []; }
function normalizePlanData(planData) {
    if (!planData || typeof planData !== 'object' || Array.isArray(planData)) return {};
    // Never normalize/deduplicate/prune persisted rows on an unrelated write.
    return Object.fromEntries(Object.entries(planData).filter(([, items]) => Array.isArray(items)));
}
function readLocalPlan() {
    try{const plan=readLocalPlanRaw();observeLocalOperation('planner','plan-read',true,null,{coalesce:true});return plan;}
    catch(error){observeLocalOperation('planner','plan-read',false,'STORE-01',{coalesce:true});throw error;}
}
function readLocalPlanRaw() {
    const storage = getSafeLocalStorage();
    if (!storage) throw Error('Planner storage unavailable');
    const bytes = storage.getItem(PLANNER_KEY);
    if (bytes === null) return {};
    const parsed = JSON.parse(bytes);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.values(parsed).some(rows => !Array.isArray(rows))) throw Error('Invalid stored planner data; refusing to overwrite');
    return parsed;
}
function writeLocalPlan(planData) {
    if (!safeSetJson(PLANNER_KEY, planData)) return makeStorageWriteFailure(PLANNER_KEY);
    return { ok: true, plan: planData };
}
function readRemoved() { return safeGetJson(REMOVED_KEY, {}) || {}; }
function timestamp(item) { const n = Date.parse(item?.planUpdatedAt || item?.updatedAt || ''); return Number.isFinite(n) ? n : 0; }
function rowEqual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function sameDurableRow(a, b, date) {
    return a && b && (durableKey(a,date) === durableKey(b,date) ||
        ((!a.savedPlanId || !b.savedPlanId) && occurrenceSlot(a,date) === occurrenceSlot(b,date)) ||
        // Two explicitly saved Planner identities are independent user-owned
        // rows even if they refer to the same source event. A publisher alias
        // may reconcile a legacy row, never coalesce distinct savedPlanIds.
        ((!a.savedPlanId || !b.savedPlanId) && sameSourceBackedPlannerEvent(a,b,date)));
}
function removalFor(item,date) {
    const removed=readRemoved();
    return removed[durableKey(item,date)] || removed[legacyDurableKey(item,date)];
}
// A conditional full-plan write is permitted only if every remote row is
// represented without loss, or a uniquely identified older revision was
// explicitly changed/deleted locally. Ambiguous legacy conflicts fail closed.
function remoteRowsAccountedFor(remotePlan, outbound) {
    for (const [date, rows] of Object.entries(remotePlan)) {
        const available = [...(outbound[date] || [])];
        for (const row of rows) {
            const exact = available.findIndex(x => rowEqual(x,row));
            if (exact >= 0) { available.splice(exact,1); continue; }
            const matching = available.map((x,i)=>sameDurableRow(x,row,date)?i:-1).filter(i=>i>=0);
            if (matching.length === 1 && timestamp(row) && timestamp(available[matching[0]]) > timestamp(row)
                && rows.filter(x=>sameDurableRow(x,row,date)).length === 1) {
                available.splice(matching[0],1); continue;
            }
            const removal = removalFor(row,date);
            if (matching.length === 0 && removal?.priorTimestamp && timestamp(row) && timestamp(row) <= removal.priorTimestamp
                && rows.filter(x=>sameDurableRow(x,row,date)).length === 1) continue;
            return false;
        }
    }
    return true;
}
async function writableRemotePlan() {
    const response = await fetch(`${API_BASE}/user_plan`, {cache:'no-store'});
    if (!response.ok) return null;
    const etag = response.headers?.get('ETag');
    const plan = await response.json();
    if (!etag || !plan || typeof plan !== 'object' || Array.isArray(plan) || Object.values(plan).some(rows=>!Array.isArray(rows))) return null;
    return {plan,etag};
}
// Only an unambiguous, explicitly newer revision may replace an unchanged
// local record. Remote absence is never deletion authority. Local edits that
// occur while GET is in flight always win, even against a newer timestamp.
function mergePlans(localPlan, remotePlan, requestStart = localPlan, startVersion = mutationVersion) {
    const merged = Object.fromEntries(Object.entries(localPlan).map(([date, rows]) => [date, [...rows]]));
    const removed = readRemoved();
    for (const [date, rows] of Object.entries(normalizePlanData(remotePlan))) {
        const target = merged[date] ||= [];
        const imported = new Set();
        for (const remote of rows) {
            if (!remote || typeof remote !== 'object') continue;
            const key = durableKey(remote, date);
            if (removed[key] || removed[legacyDurableKey(remote, date)]) continue;
            const matching = row => sameDurableRow(row, remote, date);
            if (Math.max(changedKeys.get(key) || 0, changedKeys.get(legacyDurableKey(remote,date)) || 0) > startVersion) continue;
            const matches = target.map((row, i) => matching(row) && !imported.has(i) ? i : -1).filter(i => i >= 0);
            const started = (requestStart[date] || []).filter(matching);
            if (matches.length === 0) {
                if (!started.length) { imported.add(target.length); target.push(remote); }
                continue;
            }
            if (matches.length !== 1 || started.length !== 1) continue;
            const i = matches[0], current = target[i];
            if (rowEqual(current, started[0]) && timestamp(current) && timestamp(remote) > timestamp(current)) {
                target[i] = { ...current, ...remote, savedPlanId: current.savedPlanId || remote.savedPlanId || getItemKey(current), planUpdatedAt: remote.planUpdatedAt || remote.updatedAt };
            }
        }
        if (!target.length) delete merged[date];
    }
    return merged;
}
async function synchronizePlan() {
    const recovery = await recoverLegacyPlannerSeed();
    if (!recovery.ok) return recovery;
    const requestStart = readLocalPlan();
    const startVersion = mutationVersion;
    const remote = await quarantineLegacyRemotePlan(await fetchRemotePlan());
    const local = readLocalPlan();
    const merged = mergePlans(local, remote, requestStart, startVersion);
    if (rowEqual(local, merged)) return { ok: true, plan: local };
    return writeLocalPlan(merged);
}
function readLocalBlacklist() { return normalizeBlacklistData(safeGetJson(BLACKLIST_KEY, [])); }
function writeLocalBlacklist(list) {
    const normalized = normalizeBlacklistData(list);
    if (!safeSetJson(BLACKLIST_KEY, normalized)) {
        return makeStorageWriteFailure(BLACKLIST_KEY);
    }
    return { ok: true, list: normalized };
}
export function isPlannerStorageSuccess(result) {
    return result === true || result?.ok === true;
}

export function getPlannerStorageError(result, fallback = 'Planner storage operation failed') {
    return typeof result?.error === 'string' ? result.error : fallback;
}

async function fetchRemotePlan() {
    if (!isStaticHostRuntime()) {
        try {
            const apiResponse = await fetch(`${API_BASE}/user_plan`);
            if (apiResponse.ok) return normalizePlanData(await apiResponse.json());
        } catch (e) {
            console.warn('[PlannerStorage] API plan fetch unavailable', e);
        }
    }
    // Public app publications are not a personal Planner backup. Never import
    // bundled user_plan.json; the private API and explicit local saves own plans.
    return {};
}

async function fetchRemoteBlacklist() {
    if (!isStaticHostRuntime()) {
        try {
            const apiResponse = await fetch(`${API_BASE}/blacklist`);
            if (apiResponse.ok) return normalizeBlacklistData(await apiResponse.json());
        } catch (e) {
            console.warn('[PlannerStorage] API blacklist fetch unavailable', e);
        }
    }
    try {
        const staticResponse = await fetch(STATIC_BLACKLIST_URL);
        if (staticResponse.ok) return normalizeBlacklistData(await staticResponse.json());
    } catch (e) {
        console.warn('[PlannerStorage] Static blacklist fetch unavailable', e);
    }
    return [];
}

// One row by its durable identity, then by its legacy aliases. An ambiguous
// match is an error: never guess which user-owned row to change.
function findPlanRow(parsed, date, itemId) {
    const itemKey = getItemKey(itemId);
    const rows = parsed[date];
    if (!rows) return { error: { ok: false, reason: 'not-found', error: 'Planner item was not found' } };
    const exact = rows.filter(i => getSavedPlanIdentity(i,date) === itemKey || getItemKey(i) === itemKey);
    const matches = exact.length ? exact : rows.filter(i => i.hiddenKey === itemKey || i.canonicalId === itemKey);
    if (matches.length !== 1) return { error: { ok: false, reason: matches.length ? 'ambiguous-id' : 'not-found', error: 'Planner item identity is not unique' } };
    return { row: matches[0] };
}
// The removal markers and the plan are two writes. Markers go first; if the
// plan write then fails, their exact earlier bytes are put back so a rejected
// change cannot affect later synchronization.
function writePlanAndRemoved(parsed, editRemoved) {
    const storage = getSafeLocalStorage();
    const beforeBytes = storage?.getItem(REMOVED_KEY) ?? null;
    const removed = readRemoved();
    editRemoved(removed);
    if (!safeSetJson(REMOVED_KEY, removed)) return makeStorageWriteFailure(REMOVED_KEY);
    const result = writeLocalPlan(parsed);
    if (isPlannerStorageSuccess(result)) return result;
    try {
        if (beforeBytes === null) storage?.removeItem(REMOVED_KEY);
        else storage?.setItem(REMOVED_KEY, beforeBytes);
    } catch (rollbackError) {
        return { ...result, rollbackFailed: true, error: `${result.error}; removal marker restoration failed: ${rollbackError?.message || rollbackError}` };
    }
    return result;
}
function markRemoved(removed, row, date) {
    const tombstone = { priorTimestamp: timestamp(row), removedAt: Date.now() };
    removed[durableKey(row, date)] = tombstone;
    removed[legacyDurableKey(row, date)] = tombstone;
}
function clearRemoved(removed, row, date) {
    delete removed[durableKey(row, date)];
    delete removed[legacyDurableKey(row, date)];
}
// Replace one row, on the same day or another, as a single plan write.
function replaceRow(parsed, date, current, nextDate, next) {
    if (nextDate === date) {
        parsed[date] = parsed[date].map(row => row === current ? next : row);
    } else {
        parsed[date] = parsed[date].filter(row => row !== current);
        if (hasSimilarPlanItem(parsed[nextDate], next, nextDate)) return { ok: false, reason: 'duplicate', error: 'This item is already planned on that day' };
        if (!parsed[date].length) delete parsed[date];
        parsed[nextDate] = [...(parsed[nextDate] || []), next];
    }
    const result = writePlanAndRemoved(parsed, removed => {
        if (nextDate !== date) markRemoved(removed, current, date);
        clearRemoved(removed, next, nextDate);
    });
    if (!isPlannerStorageSuccess(result)) return result;
    markMutation(current, date);
    markMutation(next, nextDate);
    plannerStorage.savePlanToApi(parsed);
    return { ok: true, date: nextDate, item: next, previous: { date, item: current } };
}
const EDITABLE_FIELDS = ['title', 'link', 'note', 'plannerTime', 'plannerPlace', 'plannerDoneAt'];
const isDay = value => typeof value === 'string' && toLocalDateKey(value) === value;

// Work out what an imported plan would change, without writing. Nothing local
// is dropped: a row is added, replaced by a newer copy of itself, or skipped.
function planImport(parsed, incoming) {
    const next = Object.fromEntries(Object.entries(parsed).map(([date, rows]) => [date, [...rows]]));
    const seen = new Map();
    for (const rows of Object.values(incoming)) for (const row of rows) {
        if (row?.savedPlanId) seen.set(row.savedPlanId, (seen.get(row.savedPlanId) || 0) + 1);
    }
    const added = [], updated = [];
    let same = 0, invalid = 0;
    for (const [date, rows] of Object.entries(incoming)) for (const row of rows) {
        const item = (isDay(date) || date === 'undated') && normalizePlanItem({ ...row, planDate: isDay(date) ? date : null,
            planUpdatedAt: row?.planUpdatedAt || new Date().toISOString() }, isDay(date) ? date : null);
        if (!item) { invalid += 1; continue; }
        // The same saved item may have been moved to another day on the other
        // device. Follow it only when its identity is unique in both plans.
        const elsewhere = row.savedPlanId && seen.get(row.savedPlanId) === 1
            ? Object.entries(next).flatMap(([day, list]) => list.filter(x => x.savedPlanId === row.savedPlanId).map(x => ({ date: day, item: x }))) : [];
        const sameDay = (next[date] || []).filter(x => sameDurableRow(x, item, date)).map(x => ({ date, item: x }));
        const match = sameDay.length === 1 ? sameDay[0] : !sameDay.length && elsewhere.length === 1 ? elsewhere[0] : null;
        if (match) {
            if (rowEqual(match.item, row) || timestamp(row) <= timestamp(match.item)) { same += 1; continue; }
            next[match.date] = next[match.date].filter(x => x !== match.item);
            if (!next[match.date].length) delete next[match.date];
            next[date] = [...(next[date] || []), item];
            updated.push({ date, item, previous: match });
        } else if (sameDay.length || hasSimilarPlanItem(next[date], item, date)
            || Object.values(next).some(list => list.some(x => sameCivicPlanOccurrence(x, item)))) {
            same += 1;
        } else {
            next[date] = [...(next[date] || []), item];
            added.push({ date, item });
        }
    }
    return { next, added, updated, same, invalid };
}

// Told about every change made in this window. Used only by the optional
// Planner account; without one the list stays empty.
const changeListeners = new Set();
function announceChange() { for (const listener of changeListeners) listener(); }

const plannerStorage = {
    onChange: listener => { changeListeners.add(listener); return () => changeListeners.delete(listener); },
    // For the account: what is stored now, and one step that replaces it.
    // Unreadable data throws here, so it is never taken for an empty plan.
    readStored: () => ({ plan: readLocalPlan(), dismissed: readLocalBlacklist(), present: getSafeLocalStorage().getItem(PLANNER_KEY) !== null }),
    replaceStored: ({ plan, dismissed }) => {
        const before = readLocalBlacklist();
        const listed = writeLocalBlacklist(dismissed);
        if (!isPlannerStorageSuccess(listed)) return listed;
        const result = writeLocalPlan(plan);
        if (!isPlannerStorageSuccess(result)) { writeLocalBlacklist(before); return result; }
        // Open pages already reload the plan when another window changes it.
        window.dispatchEvent(new StorageEvent('storage', { key: PLANNER_KEY }));
        return { ok: true };
    },
    sync: async () => {
        try {
            const remoteBlacklist = await fetchRemoteBlacklist();
            const localBlacklist = plannerStorage.getBlacklist();
            const mergedBlacklist = new Set([...localBlacklist, ...remoteBlacklist]);
            const blacklistWrite = writeLocalBlacklist([...mergedBlacklist]);
            if (!isPlannerStorageSuccess(blacklistWrite)) return blacklistWrite;
            return await synchronizePlan();
        } catch (e) {
            console.warn('[PlannerStorage] Sync failed', e);
            return { ok: false, reason: 'sync-failed', error: e?.message || String(e) };
        }
    },
    loadBlacklistFromApi: async () => {
        try {
            const remoteBlacklist = await fetchRemoteBlacklist();
            const mergedBlacklist = new Set([...readLocalBlacklist(), ...remoteBlacklist]);
            const result = writeLocalBlacklist([...mergedBlacklist]);
            if (!isPlannerStorageSuccess(result)) return result;
            return mergedBlacklist;
        } catch (e) {
            console.warn('[PlannerStorage] Blacklist load from API failed', e);
            return new Set(readLocalBlacklist());
        }
    },
    loadPlanFromApi: async () => {
        try {
            const result = await synchronizePlan();
            return isPlannerStorageSuccess(result) ? result.plan : result;
        } catch (e) {
            console.warn('[PlannerStorage] Plan load from API failed', e);
            return { ok: false, reason: 'sync-failed', error: e?.message || String(e) };
        }
    },
    getPlan: () => { try { return readLocalPlan(); } catch(e) { console.warn('[PlannerStorage] Plan unreadable; retaining stored bytes',e); return {}; } },
    getUpcomingDays: (days = 14) => {
        try {
            const parsed = readLocalPlan();
            const today = toLocalDateKey(new Date());
            return Object.entries(parsed).filter(([date]) => date >= today).sort((a, b) => a[0].localeCompare(b[0])).slice(0, days).map(([date, items]) => ({ date, items }));
        } catch (e) {
            console.error('Failed to read planner storage', e);
            return [];
        }
    },
    addItem: (date, item) => {
        try {
            const parsed = readLocalPlan();
            const normalizedItem = normalizePlanItem({ ...item, planDate: date, planUpdatedAt: new Date().toISOString() }, date);
            if (!normalizedItem) return { ok: false, reason: 'invalid-item', error: 'Planner item is invalid' };
            // A newly selected Civic source may carry a revised date or a
            // different report ID. Never write a second saved plan for its
            // known city-scoped lineage, and never move the existing record.
            // An explicit restore/undo of an existing savedPlanId stays exact.
            if (!item.savedPlanId && Object.values(parsed).some(rows => rows.some(existing =>
                sameCivicPlanOccurrence(existing, normalizedItem)))) {
                return { ok: false, reason: 'duplicate', error: 'Notice is already saved in Planner' };
            }
            if (!parsed[date]) parsed[date] = [];
            if (!hasSimilarPlanItem(parsed[date], normalizedItem, date)) {
                parsed[date].push(normalizedItem);
                const result = writeLocalPlan(parsed);
                if (!isPlannerStorageSuccess(result)) return result;
                const removed = readRemoved();
                delete removed[durableKey(normalizedItem, date)];
                delete removed[legacyDurableKey(normalizedItem,date)];
                markMutation(normalizedItem,date);
                safeSetJson(REMOVED_KEY, removed);
                plannerStorage.savePlanToApi(parsed);
                return { ok: true, item: normalizedItem };
            } else if (import.meta.env.DEV) {
                console.debug('[Planner] dedupe_skip', {
                    date,
                    title: normalizedItem.title,
                    eventDateKey: normalizedItem.eventDateKey
                });
            }
            return { ok: false, reason: 'duplicate', error: 'Planner item is already saved' };
        } catch (e) { console.error('Failed to add item to planner', e); return { ok: false, reason: 'planner-add-failed', error: e?.message || String(e) }; }
    },
    removeItem: (date, itemId) => {
        try {
            const parsed = readLocalPlan();
            const { row, error } = findPlanRow(parsed, date, itemId);
            if (error) return error;
            parsed[date] = parsed[date].filter(i => i !== row);
            if (parsed[date].length === 0) delete parsed[date];
            const result = writePlanAndRemoved(parsed, removed => markRemoved(removed, row, date));
            if (!isPlannerStorageSuccess(result)) return result;
            markMutation(row,date);
            plannerStorage.savePlanToApi(parsed);
            return { ok: true };
        } catch (e) { console.error('Failed to remove item', e); return { ok: false, reason: 'planner-remove-failed', error: e?.message || String(e) }; }
    },
    // Edit the user's own fields and/or move the item to another day. The
    // publisher's eventDateKey never changes. A null field is cleared.
    updateItem: (date, itemId, changes = {}, toDate = date) => {
        try {
            if (toDate !== date && !isDay(toDate)) return { ok: false, reason: 'invalid-date', error: 'Choose a valid day' };
            const parsed = readLocalPlan();
            const { row, error } = findPlanRow(parsed, date, itemId);
            if (error) return error;
            const next = { ...row, savedPlanId: row.savedPlanId || getSavedPlanIdentity(row, date), planUpdatedAt: new Date().toISOString() };
            for (const field of EDITABLE_FIELDS) {
                if (!Object.hasOwn(changes, field)) continue;
                if (changes[field] === null || changes[field] === '') delete next[field];
                else next[field] = changes[field];
            }
            if (!String(next.title || '').trim()) return { ok: false, reason: 'invalid-item', error: 'Enter a title' };
            if (toDate !== date) Object.assign(next, { planDate: toDate, plannerDayChosen: true, plannerFirstDate: row.plannerFirstDate || date });
            return replaceRow(parsed, date, row, toDate, next);
        } catch (e) { console.error('Failed to update planner item', e); return { ok: false, reason: 'planner-update-failed', error: e?.message || String(e) }; }
    },
    // Undo for updateItem: put the earlier row back on its earlier day.
    revertItem: (date, itemId, previous) => {
        try {
            const parsed = readLocalPlan();
            const { row, error } = findPlanRow(parsed, date, itemId);
            if (error) return error;
            return replaceRow(parsed, date, row, previous.date, { ...previous.item, planUpdatedAt: new Date().toISOString() });
        } catch (e) { console.error('Failed to undo planner change', e); return { ok: false, reason: 'planner-update-failed', error: e?.message || String(e) }; }
    },
    previewImport: (incoming) => {
        try {
            const { added, updated, same, invalid } = planImport(readLocalPlan(), incoming);
            return { ok: true, added, updated, same, invalid };
        } catch (e) { return { ok: false, reason: 'planner-import-failed', error: e?.message || String(e) }; }
    },
    importPlan: (incoming) => {
        try {
            const { next, added, updated, same, invalid } = planImport(readLocalPlan(), incoming);
            if (!added.length && !updated.length) return { ok: true, added, updated, same, invalid };
            const result = writePlanAndRemoved(next, removed => {
                for (const { date, item, previous } of updated) {
                    if (previous.date !== date) markRemoved(removed, previous.item, previous.date);
                    clearRemoved(removed, item, date);
                }
                for (const { date, item } of added) clearRemoved(removed, item, date);
            });
            if (!isPlannerStorageSuccess(result)) return result;
            for (const { date, item } of [...added, ...updated]) markMutation(item, date);
            plannerStorage.savePlanToApi(next);
            return { ok: true, added, updated, same, invalid };
        } catch (e) { console.error('Planner import failed', e); return { ok: false, reason: 'planner-import-failed', error: e?.message || String(e) }; }
    },
    // Reverse one import. A row the user has changed since is left alone.
    undoImport: ({ added = [], updated = [] } = {}) => {
        try {
            const parsed = readLocalPlan();
            const undone = [], restored = [];
            let kept = 0;
            const take = ({ date, item }) => {
                const row = (parsed[date] || []).find(x => rowEqual(x, item));
                if (!row) { kept += 1; return false; }
                parsed[date] = parsed[date].filter(x => x !== row);
                if (!parsed[date].length) delete parsed[date];
                return true;
            };
            for (const entry of added) if (take(entry)) undone.push(entry);
            for (const entry of updated) if (take(entry)) {
                const { date, item } = entry.previous;
                parsed[date] = [...(parsed[date] || []), item];
                undone.push(entry); restored.push(entry.previous);
            }
            const result = writePlanAndRemoved(parsed, removed => {
                for (const { date, item } of undone) markRemoved(removed, item, date);
                for (const { date, item } of restored) clearRemoved(removed, item, date);
            });
            if (!isPlannerStorageSuccess(result)) return result;
            for (const { date, item } of [...undone, ...restored]) markMutation(item, date);
            plannerStorage.savePlanToApi(parsed);
            return { ok: true, kept };
        } catch (e) { console.error('Planner import undo failed', e); return { ok: false, reason: 'planner-import-failed', error: e?.message || String(e) }; }
    },
    merge: (dates, newItems) => {
        try {
            const parsed = readLocalPlan();
            let changed = false;
            dates.forEach(date => {
                if (!parsed[date]) parsed[date] = [];
                (newItems || []).forEach(rawItem => {
                    const item = normalizePlanItem({ ...rawItem, planUpdatedAt: new Date().toISOString() }, date);
                    if (item && !hasSimilarPlanItem(parsed[date], item, date)) { parsed[date].push(item); markMutation(item,date); changed = true; }
                });
            });
            if (changed) {
                const result = writeLocalPlan(parsed);
                if (!isPlannerStorageSuccess(result)) return result;
                plannerStorage.savePlanToApi(parsed);
            }
            return { ok: true, changed };
        } catch (e) { console.error('Merge failed', e); return { ok: false, reason: 'planner-merge-failed', error: e?.message || String(e) }; }
    },
    savePlanToApi: async () => {
        announceChange();
        try {
            // Callers already committed the explicit local mutation. Do not
            // rewrite local storage from a delayed outbound synchronization.
            if (isStaticHostRuntime()) return true;
            // Serialize full-plan POSTs in this runtime; each dispatch reads
            // current committed state. An older in-flight write cannot finish
            // after a newer write from this same client.
            const send = async () => {
                for (let attempt=0; attempt<2; attempt++) {
                    const requestStart = readLocalPlan(), startVersion = mutationVersion;
                    const remote = await writableRemotePlan();
                    // Older servers without a revision token cannot safely
                    // accept a whole-plan replacement. Local saving remains durable.
                    if (!remote) return false;
                    const local = readLocalPlan();
                    const outbound = mergePlans(local,remote.plan,requestStart,startVersion);
                    if (!remoteRowsAccountedFor(remote.plan,outbound)) return false;
                    const response = await fetch(`${API_BASE}/user_plan`, {method:'POST',headers:{'Content-Type':'application/json','If-Match':remote.etag},body:JSON.stringify(outbound)});
                    if (response.ok) return true;
                    if (response.status !== 412) return false;
                }
                return false;
            };
            const operation = planPostQueue.then(send, send);
            planPostQueue = operation.catch(() => false);
            return await operation;
        } catch (e) { console.warn('API save plan error:', e); return false; }
    },
    // Both accept one ID or a list, and write once.
    addToBlacklist: (ids) => {
        try {
            const list = readLocalBlacklist();
            const known = new Set(list);
            const keys = normalizeBlacklistData([ids].flat());
            if (!keys.length) return;
            const added = keys.filter(key => !known.has(key));
            if (!added.length) return { ok: true, skipped: true };
            const next = [...list, ...added];
            const blacklistWrite = writeLocalBlacklist(next);
            if (!isPlannerStorageSuccess(blacklistWrite)) return blacklistWrite;
            plannerStorage.saveBlacklistToApi(next);
            return { ok: true };
        } catch (e) { console.error('Failed to blacklist', e); return { ok: false, reason: 'blacklist-failed', error: e?.message || String(e) }; }
    },
    removeFromBlacklist: (ids) => {
        try {
            const keys = new Set(normalizeBlacklistData([ids].flat()));
            const list = readLocalBlacklist();
            const next = list.filter(entry => !keys.has(entry));
            if (next.length === list.length) return { ok: true, skipped: true };
            const result = writeLocalBlacklist(next);
            if (!isPlannerStorageSuccess(result)) return result;
            plannerStorage.saveBlacklistToApi(next);
            return { ok: true };
        } catch (e) { console.error('Failed to restore suggestion', e); return { ok: false, reason: 'blacklist-failed', error: e?.message || String(e) }; }
    },
    getBlacklist: () => { try { return new Set(readLocalBlacklist()); } catch { return new Set(); } },
    saveBlacklistToApi: async (list) => {
        announceChange();
        try {
            const normalizedList = normalizeBlacklistData(list);
            const result = writeLocalBlacklist(normalizedList);
            if (!isPlannerStorageSuccess(result)) return result;
            if (isStaticHostRuntime()) return true;
            await fetch(`${API_BASE}/blacklist`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(normalizedList) });
            return true;
        } catch (e) { console.warn('API save blacklist error:', e); return false; }
    }
};

export const __plannerStorageInternalsForTest = { sameDurableRow };

export default plannerStorage;
