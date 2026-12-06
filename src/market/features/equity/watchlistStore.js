/**
 * Shared in-memory and versioned storage store for the NSE Equity Watchlist.
 * Ensures synchronization between Overview (WatchlistSummary) and Full Workspace (EquityResearchPanel).
 *
 * Implements P0-01 storage contract:
 * - Authoritative record: newsapp.market-watchlist.v2 envelope.
 * - Non-destructive in-memory normalization of legacy newsapp.india-watchlist.v1 without disk modification.
 * - Graceful degradation to session memory when localStorage throws.
 */
import { useSyncExternalStore } from 'react';
import { reconcileSavedKeys, retainMarketConflict, runMarketWrite } from '../../contracts/localRecordReconciliation.js';
import { planLegacyNseWatchlist } from '../../contracts/instrumentIdentity.js';
import { fromCanonicalKey, MAX_WATCHLIST_LIMIT } from './equityModel.js';
import { resolveNseResearchKey } from './equityResearchResolution.js';

export const WATCHLIST_V2_KEY = 'newsapp.market-watchlist.v2';
export const WATCHLIST_V1_KEY = 'newsapp.india-watchlist.v1';

export function createWatchlistStore({
  storage = (typeof window !== 'undefined' ? window.localStorage : null),
  storageKeyV2 = WATCHLIST_V2_KEY,
  storageKeyV1 = WATCHLIST_V1_KEY,
  maxLimit = MAX_WATCHLIST_LIMIT,
} = {}) {
  let keys = [];
  let revision = 1;
  let isPersistent = true;
  let errorMessage = null;
  let cachedState = null;
  let preserveUnreadableV2 = false;
  let persistedV2Raw = null;
  let baseKeys=[];
  const subscribers = new Set();

  function invalidateCache() {
    cachedState = null;
  }

  function notify() {
    const state = getState();
    subscribers.forEach((callback) => {
      try {
        callback(state);
      } catch (err) {
        console.error('WatchlistStore subscriber error:', err);
      }
    });
  }

  function getState() {
    if (
      !cachedState ||
      cachedState.revision !== revision ||
      cachedState.isPersistent !== isPersistent ||
      cachedState.errorMessage !== errorMessage
    ) {
      cachedState = Object.freeze({
        keys: [...keys],
        revision,
        isPersistent,
        errorMessage,
        count: keys.length,
        maxLimit,
        isFull: keys.length >= maxLimit,
      });
    }
    return cachedState;
  }

  function trySave() {
    invalidateCache();
    if (!storage || preserveUnreadableV2) {
      isPersistent = false;
      return;
    }
    try {
      const remoteRaw=storage.getItem(storageKeyV2);
      if(remoteRaw!==persistedV2Raw){
        try{
          if(remoteRaw===null)throw Error('Saved list was removed in another tab');
          const remote=JSON.parse(remoteRaw),rows=Array.isArray(remote)?remote:remote?.schemaVersion===2?remote.keys:null;
          if(!Array.isArray(rows)||rows.some(k=>!fromCanonicalKey(k)))throw Error('Unreadable remote list');
          const remoteKeys=rows.map(k=>'NSE:'+fromCanonicalKey(k));
          keys=reconcileSavedKeys(baseKeys,keys,remoteKeys,maxLimit);
          revision=Math.max(revision,Number(remote.revision)||1);
          persistedV2Raw=remoteRaw;
        }catch(error){
          const recovery=retainMarketConflict(storage,storageKeyV2,{schemaVersion:2,keys:[...keys]});
          isPersistent=false;errorMessage=error.message+'. Local list retained '+(recovery?'in local recovery and this session.':'for this session.');
          return;
        }
      }
      const payload = {
        schemaVersion: 2,
        exchange: 'NSE',
        revision: ++revision,
        keys: [...keys],
        updatedAt: new Date().toISOString(),
      };
      const raw = JSON.stringify(payload);
      if(storage.getItem(storageKeyV2)!==persistedV2Raw){
        retainMarketConflict(storage,storageKeyV2,payload);isPersistent=false;errorMessage='Another tab changed the list during saving. Local changes retained for recovery.';return;
      }
      storage.setItem(storageKeyV2, raw);
      if(storage.getItem(storageKeyV2)!==raw){retainMarketConflict(storage,storageKeyV2,payload);isPersistent=false;errorMessage='Another tab changed the list during saving. Local changes retained for recovery.';return;}
      persistedV2Raw = raw;
      baseKeys=[...keys];
      isPersistent = true;
      errorMessage = null;
    } catch {
      // Storage unavailable or quota exceeded (MKT-030)
      isPersistent = false;
      errorMessage = 'Saved for this session only. Browser storage is unavailable or denied.';
    }
  }

  // --- Initial Load State Machine (P0-01) ---
  function init() {
    if (!storage) {
      isPersistent = false;
      return;
    }

    let v2Raw = null;
    try {
      v2Raw = storage.getItem(storageKeyV2);
    } catch {
      preserveUnreadableV2 = true;
      isPersistent = false;
      errorMessage = 'Existing watchlist could not be read. Preserving stored records; local changes are session only.';
      return;
    }
    persistedV2Raw = v2Raw;

    if (v2Raw != null) {
      // Case 1: V2 exists
      try {
        const parsed = JSON.parse(v2Raw);
        // WP09 migration historically writes an array; accept both formats without rewriting.
        const storedKeys = Array.isArray(parsed) ? parsed :
          (parsed?.schemaVersion === 2 && Array.isArray(parsed.keys) ? parsed.keys : null);
        if (storedKeys) {
          const valid = [];
          for (const item of storedKeys) {
            const sym = fromCanonicalKey(item);
            if (sym && valid.length < maxLimit && !valid.includes(`NSE:${sym}`)) {
              valid.push(`NSE:${sym}`);
            }
          }
          keys = valid;
          revision = typeof parsed.revision === 'number' ? parsed.revision : 1;
          isPersistent = true;
          return;
        }
        // Malformed V2
        preserveUnreadableV2 = true;
        errorMessage = 'Watchlist V2 storage is malformed. Preserving existing records without overwrite.';
        isPersistent = false;
        return;
      } catch {
        preserveUnreadableV2 = true;
        errorMessage = 'Watchlist V2 storage is corrupt. Preserving existing records without overwrite.';
        isPersistent = false;
        return;
      }
    }

    // Case 2: V2 absent, check legacy V1
    let v1Raw = null;
    try {
      v1Raw = storage.getItem(storageKeyV1);
    } catch {
      // Ignore
    }

    if (v1Raw != null && v1Raw.trim() !== '') {
      try {
        const parsedV1 = JSON.parse(v1Raw);
        if (Array.isArray(parsedV1)) {
          // Normalize in-memory only (DO NOT mutate or write to V1 on disk)
          const plan = planLegacyNseWatchlist(parsedV1, maxLimit);
          keys = plan.keys;
          isPersistent = true;
          return;
        }
      } catch {
        // Ignore malformed V1
      }
    }

    // Case 3: Clean state
    keys = [];
    isPersistent = true;
  }

  init();
  baseKeys=[...keys];

  return {
    getState,
    syncExternal(raw){
      // Never discard local session-only edits or overwrite corrupt bytes.
      if(!isPersistent||raw===persistedV2Raw||raw==null)return;
      try{
        const parsed=JSON.parse(raw),rows=Array.isArray(parsed)?parsed:parsed?.schemaVersion===2?parsed.keys:null;
        if(!Array.isArray(rows)||rows.length>maxLimit||rows.some(k=>!fromCanonicalKey(k)))return;
        const normalized=[...new Set(rows.map(k=>'NSE:'+fromCanonicalKey(k)))];
        keys=normalized;baseKeys=[...keys];persistedV2Raw=raw;revision=Math.max(revision+1,Number(parsed.revision)||1);
        invalidateCache();notify();
      }catch{/* Preserve the last valid list. */}
    },
    subscribe(callback) {
      subscribers.add(callback);
      return () => subscribers.delete(callback);
    },
    addKey(symbolOrKey) {
      const canonical = resolveNseResearchKey(symbolOrKey);

      if (!canonical) {
        return { ok: false, reason: 'Invalid NSE symbol format' };
      }
      if (keys.includes(canonical)) {
        return { ok: false, reason: `${fromCanonicalKey(canonical) || canonical} is already in watchlist` };
      }
      if (keys.length >= maxLimit) {
        return { ok: false, reason: `Watchlist limit (${maxLimit}) reached. Remove a symbol first.` };
      }

      keys = [...keys, canonical];
      trySave();
      notify();
      return { ok: true, keys: [...keys] };
    },
    removeKey(symbolOrKey) {
      const canonical = resolveNseResearchKey(symbolOrKey);

      if (!canonical || !keys.includes(canonical)) {
        return { ok: false, reason: 'Symbol not found in watchlist' };
      }

      keys = keys.filter(k => k !== canonical);
      trySave();
      notify();
      return { ok: true, keys: [...keys] };
    },
    reorderKeys(fromIndex, toIndex) {
      if (
        fromIndex < 0 ||
        fromIndex >= keys.length ||
        toIndex < 0 ||
        toIndex >= keys.length ||
        fromIndex === toIndex
      ) {
        return { ok: false, reason: 'Invalid reorder indices' };
      }

      const next = [...keys];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      keys = next;

      trySave();
      notify();
      return { ok: true, keys: [...keys] };
    },
    mergeKeys(newKeys) {
      if (!Array.isArray(newKeys)) {
        return { ok: false, reason: 'Input must be an array of keys' };
      }

      const existingSet = new Set(keys);
      const added = [];

      for (const item of newKeys) {
        const canonical = resolveNseResearchKey(item);
        if (canonical && !existingSet.has(canonical) && (keys.length + added.length) < maxLimit) {
          existingSet.add(canonical);
          added.push(canonical);
        }
      }

      if (added.length === 0) {
        return { ok: false, reason: 'No new unique symbols could be added', addedCount: 0 };
      }

      keys = [...keys, ...added];
      trySave();
      notify();
      return { ok: true, addedCount: added.length, keys: [...keys] };
    },
  };
}

// Default singleton store for intra-document synchronization across components
export const defaultWatchlistStore = createWatchlistStore();
if(typeof window!=='undefined')window.addEventListener('storage',event=>{
  if(event.key===WATCHLIST_V2_KEY){try{defaultWatchlistStore.syncExternal(window.localStorage.getItem(WATCHLIST_V2_KEY));}catch{/* Session state remains usable. */}}
});

/**
 * React hook to bind any component to the watchlist store.
 */
export function useWatchlist(store = defaultWatchlistStore) {
  const state = useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState
  );

  return {
    ...state,
    addKey: key=>runMarketWrite(WATCHLIST_V2_KEY,()=>store.addKey(key)),
    removeKey: key=>runMarketWrite(WATCHLIST_V2_KEY,()=>store.removeKey(key)),
    reorderKeys: (from,to)=>runMarketWrite(WATCHLIST_V2_KEY,()=>store.reorderKeys(from,to)),
    mergeKeys: keys=>runMarketWrite(WATCHLIST_V2_KEY,()=>store.mergeKeys(keys)),
  };
}
