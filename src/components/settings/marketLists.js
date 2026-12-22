/**
 * One file with the reader's market lists: stocks, funds, notes, gold and cash,
 * chosen indices, pairs and coins, and the cash plan. Accounts and trades have
 * their own backup. A list that fails its check is left out, never guessed.
 */
import { fromCanonicalKey, MAX_WATCHLIST_LIMIT } from '../../market/features/equity/equityModel.js';
import { planLegacyNseWatchlist } from '../../market/contracts/instrumentIdentity.js';
import { WATCHLIST_V1_KEY, WATCHLIST_V2_KEY } from '../../market/features/equity/watchlistStore.js';
import { MAX_NOTE_LENGTH, NOTES_STORAGE_KEY } from '../../market/features/equity/notesStore.js';
import { SAVED_FUNDS_STORAGE_KEY } from '../../market/features/funds/fundStore.js';
import { CASH_PLAN_STORAGE_KEY, decodeCashPlan } from '../../market/features/portfolio/cashFlowPlan.js';
import { MAX_ASSETS, cleanAssets } from '../../market-s/data/holdings.js';
import { cleanList } from '../../market-s/ui/lists.js';
import { ASSETS_KEY } from '../../market-s/ui/assets.js';

export const MARKET_LISTS_SCHEMA = 'market-lists-v1';
export const MARKET_LISTS_MAX_BYTES = 256 * 1024;
const NOTES_MAX = 500;

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const symbolsOf = value => {
  const rows = Array.isArray(value) ? value : isObject(value) ? value.keys : null;
  if (!Array.isArray(rows)) return null;
  const keys = [...new Set(rows.map(fromCanonicalKey))];
  return keys.every(Boolean) && keys.length <= MAX_WATCHLIST_LIMIT ? keys.map(symbol => 'NSE:' + symbol) : null;
};
/** The oldest list holds plain symbols, without NSE: in front. */
const oldSymbolsOf = value => { const { keys, rejected } = planLegacyNseWatchlist(value); return keys.length && !rejected.length ? keys : null; };
const codesOf = value => (Array.isArray(value) && value.length <= 12 && value.every(code => /^\d{3,8}$/.test(String(code)))
  ? [...new Set(value.map(String))] : null);
const notesOf = value => {
  const rows = isObject(value?.notes) ? Object.entries(value.notes) : null;
  if (!rows || rows.length > NOTES_MAX) return null;
  const good = rows.every(([key, note]) => fromCanonicalKey(key) && isObject(note) && typeof note.text === 'string' && note.text.length <= MAX_NOTE_LENGTH);
  return good ? Object.fromEntries(rows.map(([key, note]) => [key, {
    text: note.text, updatedAt: Number.isFinite(Date.parse(note.updatedAt)) ? note.updatedAt : new Date(0).toISOString(), isPersistent: true,
  }])) : null;
};
const choices = name => value => {
  if (!Array.isArray(value) || !value.length || value.length > 20) return null;
  const kept = cleanList(name, value);
  return kept.length === new Set(value).size && kept.every(id => value.includes(id)) ? kept : null;
};
const count = one => rows => `${rows.length} ${rows.length === 1 ? one.replace(/ies$/, 'y').replace(/s$/, '') : one}`;

/** read: stored value to plain list, or null when it is missing or damaged. wrap: plain list to stored value. */
const LISTS = Object.freeze({
  stocks: { key: WATCHLIST_V2_KEY, oldKey: WATCHLIST_V1_KEY, readOld: oldSymbolsOf, read: symbolsOf, say: count('stocks'),
    wrap: (keys, now) => ({ schemaVersion: 2, exchange: 'NSE', revision: 1, keys, updatedAt: now }) },
  funds: { key: SAVED_FUNDS_STORAGE_KEY, read: codesOf, say: count('funds') },
  notes: { key: NOTES_STORAGE_KEY, read: value => notesOf(isObject(value) && !('notes' in value) ? { notes: value } : value),
    say: notes => count('notes')(Object.keys(notes)), wrap: (notes, now) => ({ schemaVersion: 1, exchange: 'NSE', notes, updatedAt: now }) },
  goldAndCash: { key: ASSETS_KEY, say: count('gold and cash entries'),
    read: value => (Array.isArray(value) && value.length <= MAX_ASSETS && cleanAssets(value).length === value.length ? cleanAssets(value) : null) },
  indices: { key: 'newsapp.market-s.indices.v1', read: choices('indices'), say: rows => `${rows.length} indices` },
  pairs: { key: 'newsapp.market-s.pairs.v1', read: choices('pairs'), say: count('currency pairs') },
  coins: { key: 'newsapp.market-s.coins.v1', read: choices('coins'), say: count('coins') },
  cashPlan: { key: CASH_PLAN_STORAGE_KEY, read: value => decodeCashPlan(JSON.stringify(value ?? null)), say: () => 'cash plan' },
});

const parse = raw => { try { return raw == null ? null : JSON.parse(raw); } catch { return null; } };

/** { lists, damaged }. `damaged` names lists that exist in the browser but could not be read. */
export function collectMarketLists(storage = window.localStorage) {
  const lists = {}, damaged = [];
  for (const [name, { key, oldKey, read, readOld }] of Object.entries(LISTS)) {
    const now = storage.getItem(key), old = now == null && oldKey ? storage.getItem(oldKey) : null;
    if (now == null && old == null) continue;
    const value = now == null ? readOld(parse(old)) : read(parse(now));
    if (value) lists[name] = value; else damaged.push(name);
  }
  return { lists, damaged };
}
export const marketListsFile = (lists, now = new Date()) =>
  JSON.stringify({ schema: MARKET_LISTS_SCHEMA, savedAt: now.toISOString(), lists }, null, 2);

export const describeMarketLists = lists => Object.entries(lists).map(([name, value]) => LISTS[name].say(value)).join(', ');

export function parseMarketLists(text) {
  if (new Blob([text]).size > MARKET_LISTS_MAX_BYTES) throw new Error('This file is too large to be a market lists file.');
  const file = parse(text);
  if (file?.schema !== MARKET_LISTS_SCHEMA || !isObject(file.lists)) throw new Error('This is not a market lists file.');
  const lists = {};
  for (const [name, value] of Object.entries(file.lists)) {
    if (!Object.hasOwn(LISTS, name)) throw new Error('This file has a list this app does not know.');
    const kept = LISTS[name].read(value);
    if (!kept) throw new Error('This file is damaged. Nothing was changed.');
    lists[name] = kept;
  }
  if (!Object.keys(lists).length) throw new Error('This file has no lists in it.');
  return { lists, savedAt: Number.isFinite(Date.parse(file.savedAt)) ? file.savedAt : null };
}

/** Replaces only the lists in the file. Puts everything back if any write fails. */
export function restoreMarketLists(lists, storage = window.localStorage, now = new Date()) {
  const before = new Map();
  try {
    for (const [name, value] of Object.entries(lists)) {
      const { key, wrap } = LISTS[name];
      const next = JSON.stringify(wrap ? wrap(value, now.toISOString()) : value);
      before.set(key, storage.getItem(key));
      storage.setItem(key, next);
      if (storage.getItem(key) !== next) throw new Error('not kept');
    }
  } catch {
    for (const [key, raw] of before) {
      try { if (raw == null) storage.removeItem(key); else storage.setItem(key, raw); } catch { /* The browser refuses all writes. */ }
    }
    throw new Error('This browser did not keep the lists, so your old ones are back.');
  }
}
