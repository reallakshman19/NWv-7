/**
 * The program files of a page's tabs. The first tab opens at once and the others are fetched ahead of need, so that
 * they also open without a connection. One that can't be had yet waits and opens by itself.
 * A page that was open before a release asks for files that are gone: `loadLazyRoute` lets it move to the new version.
 */
import { lazy } from 'react';
import { loadLazyRoute } from './routeChunkRecovery.js';

const GAP_MS = 1_000;
const pause = () => new Promise(done => setTimeout(done, GAP_MS));

/** `away()` is true while the place the files come from is known to be out of reach. Nothing is asked meanwhile. */
export async function openFile(load, away) {
  for (let tries = 2; ;) {
    try { return await loadLazyRoute(load); }
    catch (error) {
      // A connection that has just come back may need a few seconds before it carries anything.
      if (away()) tries = 5; else if ((tries -= 1) < 1) throw error;
    }
    do await pause(); while (away());
  }
}

export function tabFiles(files, away) {
  const here = {}, fetchFile = id => files[id]().then(file => { here[id] = file; return file; });
  return {
    // A file that is here already opens in the same moment. A promise would show the waiting words for 0.3 seconds first.
    views: Object.fromEntries(Object.keys(files).map(id => [id, lazy(() => (here[id] ? { then: open => open(here[id]) } : openFile(() => fetchFile(id), away)))])),
    /** One after the other, so that they hold nothing up. Not for a reader who asked the browser to save data. */
    async fetchAhead() {
      for (const id of Object.keys(files)) {
        if (away() || navigator.connection?.saveData) return;
        await fetchFile(id).catch(() => {});
      }
    },
  };
}
