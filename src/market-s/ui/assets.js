/** Gold and foreign cash the reader owns. Kept in this browser. */
import { useSyncExternalStore } from 'react';
import { safeGetJson, safeSetJson } from '../../data/safeStorage.js';
import { MAX_ASSETS, cleanAssets } from '../data/holdings.js';

export const ASSETS_KEY = 'newsapp.market-s.assets.v1';
let rows = null;
const listeners = new Set();
const read = () => (rows ??= cleanAssets(safeGetJson(ASSETS_KEY, [])));
const tell = () => { for (const listener of listeners) listener(); };
if (typeof window !== 'undefined') window.addEventListener?.('storage', event => { if (event.key === ASSETS_KEY) { rows = null; tell(); } });

export const useAssets = () => useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); }, read);

function keep(next) {
  rows = cleanAssets(next);
  const kept = safeSetJson(ASSETS_KEY, rows) !== false;
  tell();
  return kept ? { ok: true } : { ok: false, error: 'This browser did not keep it. It stays until you close the page.' };
}
export function addAsset(asset) {
  // Re-read first, so an entry made in another tab is not lost.
  const now = cleanAssets(safeGetJson(ASSETS_KEY, read()));
  if (now.length >= MAX_ASSETS) return { ok: false, error: `The list holds ${MAX_ASSETS} entries.` };
  const row = { ...asset, id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` };
  if (!cleanAssets([row]).length) return { ok: false, error: 'Enter an amount above zero.' };
  return keep([...now, row]);
}
export const removeAsset = id => keep(cleanAssets(safeGetJson(ASSETS_KEY, read())).filter(row => row.id !== id));
