import { useCallback, useEffect, useState } from 'react';
import { loadTamilRetainedSnapshot } from '../adapters/buzzRetentionFetcher.js';

const FRESH_MS = 10 * 60_000;
const NONE = Object.freeze([]);
let kept = { at: 0, stories: NONE };

async function read(force) {
  if (!force && kept.stories.length && Date.now() - kept.at < FRESH_MS) return kept.stories;
  const snapshot = await loadTamilRetainedSnapshot();
  // A failed read keeps the stories already on the page.
  if (snapshot.ok) kept = { at: Date.now(), stories: snapshot.sections['tamil-news'] };
  return kept.stories;
}

/** Headlines of Tamil publishers. Nothing is downloaded until `enabled`. */
export function useTamilNews(enabled) {
  const [stories, setStories] = useState(() => kept.stories);
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async (force = true) => {
    if (!enabled) return;
    setStories(await read(force));
    setLoaded(true);
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return undefined;
    let current = true;
    const load = () => read(false).then(rows => { if (current) { setStories(rows); setLoaded(true); } });
    load();
    const onReturn = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onReturn);
    return () => { current = false; document.removeEventListener('visibilitychange', onReturn); };
  }, [enabled]);
  return { stories: enabled ? stories : NONE, loaded, reload };
}
