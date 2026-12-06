// Preserve locally saved preferences and financial data on an existing deployment.
// Only migrate this application's known key families. Never overwrite newer data.
// The numeric prefix is a legacy namespace pattern, not a repository identifier.
const OLD_KEY = /^nw\d+\.(.+)$/;
const APP_KEY = /^(?:market[.-]|india-watchlist\.|omr-inr\.|following\.|weather\.timeline-hours\.)/;
export function migrateStorageIdentity(storage) {
  if (!storage) return { copied: 0, retained: 0 };
  let copied = 0, retained = 0;
  try {
    const keys = Array.from({length: storage.length}, (_, i) => storage.key(i)).filter(Boolean);
    for (const key of keys) {
      const match = OLD_KEY.exec(key);
      if (!match || !APP_KEY.test(match[1])) continue;
      const target = 'newsapp.' + match[1];
      try {
        const value = storage.getItem(key);
        if (value === null) continue;
        const existing = storage.getItem(target);
        if (existing !== null && existing !== value) { retained++; continue; }
        if (existing === null) {
          storage.setItem(target, value);
          if (storage.getItem(target) !== value) { retained++; continue; }
          copied++;
        }
        storage.removeItem(key);
      } catch { retained++; }
    }
  } catch { /* Storage unavailable; keep the original data untouched. */ }
  return { copied, retained };
}
if (typeof window !== 'undefined') {
  try { migrateStorageIdentity(window.localStorage); } catch { /* Private mode or denied storage. */ }
}
