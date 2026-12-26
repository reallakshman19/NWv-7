/** Which boxes may be active, whether boxes are allowed at all, and how each provider did. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { safeGetJson, safeSetJson } from '../../data/safeStorage.js';

export const WIDGETS_KEY = 'newsapp.market-s.widgets.v1';
export const PHONE_SLOTS = 3;
export const DESKTOP_SLOTS = 6;

function createStore(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    get: () => value,
    set(next) { value = next; for (const listener of listeners) listener(); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

const allowed = createStore(safeGetJson(WIDGETS_KEY, true) !== false);
export const useWidgetsAllowed = () => useSyncExternalStore(allowed.subscribe, allowed.get);
export function setWidgetsAllowed(on) { safeSetJson(WIDGETS_KEY, on); allowed.set(on); }

/** Last result per provider, for the Status pop-up. `drawn` is proven, `loaded` is not. */
const results = createStore({});
export const useWidgetResults = () => useSyncExternalStore(results.subscribe, results.get);
export function noteWidget(source, patch) {
  results.set({ ...results.get(), [source.sourceId]: { ...results.get()[source.sourceId], label: source.label, ...patch } });
}

/** Whose boxes the open view holds, so the page's line speaks only of them. */
const placed = createStore({});
export const useBoxesOnPage = () => useSyncExternalStore(placed.subscribe, placed.get);
export function useOnPage(sources) {
  const key = [...new Set(sources.map(source => source.sourceId))].join('|');
  useEffect(() => {
    const count = step => { const next = { ...placed.get() }; for (const id of key.split('|')) next[id] = (next[id] ?? 0) + step; placed.set(next); };
    count(1);
    return () => count(-1);
  }, [key]);
}

const hearLine = tell => { window.addEventListener('online', tell); window.addEventListener('offline', tell); return () => { window.removeEventListener('online', tell); window.removeEventListener('offline', tell); }; };
export const useOnline = () => useSyncExternalStore(hearLine, () => navigator.onLine !== false);

/** Providers that did not draw on this device last time. Their next box starts together with its second source. */
export const SLOW_KEY = 'newsapp.market-s.slow-boxes.v1';
const slowOnes = () => { const kept = safeGetJson(SLOW_KEY, []); return Array.isArray(kept) ? kept : []; };
export const isSlow = sourceId => slowOnes().includes(sourceId);
export function noteSlow(sourceId, slow) {
  if (isSlow(sourceId) !== slow) safeSetJson(SLOW_KEY, slow ? [...slowOnes(), sourceId] : slowOnes().filter(id => id !== sourceId));
}

/** How many boxes on screen are waiting for a new picture, for the Refresh button. */
const waitingBoxes = createStore(0);
export const useBoxesBusy = () => useSyncExternalStore(waitingBoxes.subscribe, waitingBoxes.get) > 0;
export function useCountAsBusy(busy) {
  useEffect(() => {
    if (!busy) return undefined;
    waitingBoxes.set(waitingBoxes.get() + 1);
    return () => waitingBoxes.set(waitingBoxes.get() - 1);
  }, [busy]);
}

/** Boxes near the screen go first, newest first. The rest keep a slot while one is free. */
export function createSlots(limit) {
  const near = new Set();
  const boxes = new Map();
  let recent = [];
  function settle() {
    const ordered = [...recent.filter(id => near.has(id)), ...recent.filter(id => !near.has(id))];
    const active = new Set(ordered.slice(0, limit()));
    for (const [id, notify] of boxes) notify(active.has(id));
  }
  return {
    add(id, notify) { boxes.set(id, notify); },
    remove(id) { boxes.delete(id); near.delete(id); recent = recent.filter(other => other !== id); settle(); },
    move(id, isNear) {
      if (isNear === near.has(id)) return;
      if (isNear) { near.add(id); recent = [id, ...recent.filter(other => other !== id)]; } else near.delete(id);
      settle();
    },
  };
}

const isPhone = () => window.matchMedia?.('(max-width: 859px)').matches ?? false;
const slots = createSlots(() => (isPhone() ? PHONE_SLOTS : DESKTOP_SLOTS));

/** True while the box in `ref` is near the screen, or was recently and a slot is free. */
export function useWidgetSlot(ref) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const id = {};
    slots.add(id, setActive);
    const observer = new IntersectionObserver(entries => slots.move(id, entries.at(-1).isIntersecting), { rootMargin: '200px 0px' });
    observer.observe(ref.current);
    return () => { observer.disconnect(); slots.remove(id); };
  }, [ref]);
  return active;
}
