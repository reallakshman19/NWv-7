/** Talks to the Market_B program on this PC: plain requests, and one live line that carries prices and events. */
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

const API = '/api/mb/v1';
export class ApiError extends Error {
  constructor(message, { status = 0, code, at } = {}) { super(message); this.name = 'ApiError'; this.status = status; this.code = code; this.at = at; }
}
export async function call(method, path, body) {
  let reply;
  try {
    reply = await fetch(API + path, { method, credentials: 'same-origin', headers: { 'X-Market-B': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new ApiError('Market(Desktop) is not running'); }
  const value = await reply.json().catch(() => null);
  if (!reply.ok) throw new ApiError(value?.error ?? 'Market(Desktop) did not answer', { status: reply.status, code: value?.code, at: value?.at });
  return value;
}
export const send = (path, body = {}) => call('POST', path, body);

// ---- the live line ----
const client = (globalThis.crypto?.randomUUID?.() ?? String(Math.random()).slice(2) + Date.now()).slice(0, 36);
const quotes = new Map(), versions = new Map(), byKey = new Map(), wants = new Map(), hearers = new Map();
let line = { state: 'connecting', status: null }, source = null, followTimer = null;
const lineListeners = new Set();
const setLine = patch => { line = { ...line, ...patch }; for (const listener of lineListeners) listener(); };

/** hear('alert', fn) runs fn for every event of that kind. */
export function hear(type, listener) {
  if (!hearers.has(type)) hearers.set(type, new Set());
  hearers.get(type).add(listener);
  return () => hearers.get(type).delete(listener);
}
const shout = (type, body) => { for (const listener of [...(hearers.get(type) ?? [])]) listener(body); };

function take(rows) {
  const touched = new Set();
  for (const quote of rows) {
    quotes.set(quote.key, quote);
    versions.set(quote.key, (versions.get(quote.key) ?? 0) + 1);
    for (const listener of byKey.get(quote.key) ?? []) touched.add(listener);
  }
  for (const listener of touched) listener();
}
async function follow() {
  followTimer = null;
  const keys = [...new Set([...wants.values()].flat())];
  try { take(await send('/follow', { screen: client, keys })); }
  // The line may not be open yet. Opening it follows again.
  catch (error) { if (error.status !== 409 && error.status !== 0) shout('trouble', error.message); }
}
const followSoon = () => { if (followTimer === null && line.state === 'open') followTimer = setTimeout(follow, 30); };

export function connect() {
  if (source || typeof EventSource === 'undefined') return;
  source = new EventSource(`${API}/stream?client=${client}`);
  source.onopen = () => { const back = line.state === 'lost'; setLine({ state: 'open' }); follow(); if (back) shout('restored', { line: true }); };
  source.onerror = async () => {
    if (source.readyState !== 2) { setLine({ state: 'lost' }); return; }
    // Refused for good: no cookie. Ask once more so the reason is certain.
    source = null;
    try { await call('GET', '/state'); setLine({ state: 'lost' }); setTimeout(connect, 3_000); }
    catch (error) { setLine({ state: error.status === 401 ? 'signed-out' : 'lost' }); if (error.status !== 401) setTimeout(connect, 3_000); }
  };
  source.addEventListener('prices', event => take(JSON.parse(event.data)));
  source.addEventListener('status', event => setLine({ status: JSON.parse(event.data) }));
  for (const type of ['alert', 'scans', 'board', 'world', 'doc', 'job', 'company', 'funds', 'trades', 'phone', 'past', 'restored']) source.addEventListener(type, event => shout(type, JSON.parse(event.data)));
}
/** True while the program does not answer. */
export const isLost = () => line.state === 'lost';
export const useLine = () => useSyncExternalStore(listener => { lineListeners.add(listener); return () => lineListeners.delete(listener); }, () => line, () => line);

/** The latest quote of each key, kept fresh while the component is on screen. Returns a function. */
export function useQuotes(keys) {
  const name = keys.join('\n');
  const list = useMemo(() => (name ? name.split('\n') : []), [name]);
  useEffect(() => {
    const id = {};
    wants.set(id, list); followSoon();
    return () => { wants.delete(id); followSoon(); };
  }, [list]);
  const subscribe = useCallback(listener => {
    for (const key of list) { if (!byKey.has(key)) byKey.set(key, new Set()); byKey.get(key).add(listener); }
    return () => { for (const key of list) byKey.get(key)?.delete(listener); };
  }, [list]);
  const version = useSyncExternalStore(subscribe, () => list.reduce((sum, key) => sum + (versions.get(key) ?? 0), 0), () => 0);
  return useMemo(() => Object.assign(key => quotes.get(key) ?? null, { version }), [version]);
}
export const useQuote = key => { const keys = useMemo(() => (key ? [key] : []), [key]); return useQuotes(keys)(key); };

// ---- requests that several places share ----
const cache = new Map();
const slotOf = path => {
  if (!cache.has(path)) cache.set(path, { state: { data: null, error: null, at: 0, busy: false }, listeners: new Set(), flight: null, turn: 0, saving: null });
  return cache.get(path);
};
const update = (slot, patch) => { slot.state = { ...slot.state, ...patch }; for (const listener of slot.listeners) listener(); };
export function reload(path) {
  const slot = slotOf(path);
  if (slot.flight) return slot.flight;
  // While something is being saved here, an answer could still show what was there before.
  if (slot.saving) return slot.saving.then(() => reload(path));
  const { turn } = slot;
  update(slot, { busy: true });
  slot.flight = (path.startsWith('{') ? sendQuery(path) : call('GET', path))
    .then(data => update(slot, slot.turn === turn ? { data, error: null, at: Date.now(), busy: false } : { busy: false }), error => update(slot, { error, busy: false }))
    .finally(() => { slot.flight = null; });
  return slot.flight;
}
/** A POST that only asks. It is named by its own text, so equal questions share an answer. */
export const query = (path, body) => JSON.stringify({ path, body });
const sendQuery = text => { const { path, body } = JSON.parse(text); return send(path, body); };
export const reloadAll = prefix => { for (const [path, slot] of cache) if (slot.listeners.size && path.includes(prefix)) reload(path); };

/** `every`: ask again after so many ms while visible. `on`: ask again after these events. */
export function useData(path, { every = 0, on = '' } = {}) {
  const subscribe = useCallback(listener => {
    if (!path) return () => {};
    const slot = slotOf(path);
    slot.listeners.add(listener);
    return () => slot.listeners.delete(listener);
  }, [path]);
  const state = useSyncExternalStore(subscribe, () => (path ? slotOf(path).state : NOTHING), () => NOTHING);
  useEffect(() => {
    if (!path) return undefined;
    if (Date.now() - slotOf(path).state.at > 2_000) reload(path);
    const again = () => { if (document.visibilityState !== 'hidden') reload(path); };
    const timer = every ? setInterval(again, every) : null;
    // News that comes while an answer is on its way may not be in that answer, so it is asked once more.
    const news = () => { const { flight } = slotOf(path); if (flight) flight.then(again); else again(); };
    const leave = [...on.split(' ').filter(Boolean), 'restored'].map(type => hear(type, news));
    return () => { clearInterval(timer); for (const stop of leave) stop(); };
  }, [path, every, on]);
  return state;
}
const NOTHING = Object.freeze({ data: null, error: null, at: 0, busy: false });

// ---- things you keep: lists, layouts, table views, notes ----
const docPath = (kind, id) => `/docs/${kind}/${id}`;
hear('doc', ({ kind, id }) => { reloadAll(docPath(kind, id)); reloadAll(`/docs/${kind}`); });
/** One change after another for each thing, in the order they were made. An older answer never replaces a newer value. */
function changeDoc(kind, id, shown, work) {
  const path = docPath(kind, id), slot = slotOf(path), turn = slot.turn += 1;
  update(slot, { data: shown, at: Date.now() });
  const mine = (slot.saving ?? Promise.resolve()).then(work).then(result => { if (slot.turn === turn) update(slot, { data: shown && result }); return result; });
  const settled = slot.saving = mine.then(() => {}, () => {}).then(() => { if (slot.saving === settled) slot.saving = null; });
  return mine.catch(error => { shout('trouble', error.message); settled.then(() => reload(path)); throw error; });
}
export const saveDoc = (kind, id, value) => changeDoc(kind, id, { ...value, id }, () => call('PUT', docPath(kind, id), value));
export const dropDoc = (kind, id) => changeDoc(kind, id, null, () => call('DELETE', docPath(kind, id)));
/** [value, save, ready]. `start` is used until something was kept. */
export function useDoc(kind, id, start) {
  const { data, at } = useData(id ? docPath(kind, id) : null);
  const save = useCallback(value => saveDoc(kind, id, value).catch(() => {}), [kind, id]);
  return [data ?? start, save, at > 0];
}
export const useDocs = kind => useData(`/docs/${kind}`).data ?? EMPTY;
const EMPTY = Object.freeze([]);
export const safeId = text => String(text).replace(/[^\w-]+/g, '-').slice(0, 60);
export const freshId = prefix => `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
