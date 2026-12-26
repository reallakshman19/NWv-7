/**
 * The program files of a page's tabs. The first tab opens at once and the others are fetched ahead of need, so that
 * they also open without a connection. One that can't be had yet waits and opens by itself.
 */
import { lazy } from 'react';
import { loadLazyRoute, reopenPage, RouteChunkLoadError, serverAnswers } from './routeChunkRecovery.js';

const GAP_MS = 1_000;
const pause = () => new Promise(done => setTimeout(done, GAP_MS));

/** Nothing is asked while `wait()` is true. */
export async function openFile(load, wait) {
  for (let answers = false; ;) {
    try { return await loadLazyRoute(load); }
    catch (error) {
      if (!(error instanceof RouteChunkLoadError)) throw error;
      // The server answers and the file still does not come. Either the browser remembers the first failure, as many do
      // until the page is loaded again, or the page is older than the release and its files are gone.
      if (answers) { if (reopenPage()) return new Promise(() => {}); throw error; }
      let left = 2;
      do {
        // A connection that has just come back may need a few seconds before it carries anything.
        if (wait()) left = 5;
        do await pause(); while (wait());
        answers = await serverAnswers();
      } while (!answers && (left -= 1) > 0);
      if (!answers) throw error;
    }
  }
}

/** `away()` is true while the place the files come from is known to be out of reach. */
export function tabFiles(files, away) {
  const here = {}, fetchFile = id => files[id]().then(file => { here[id] = file; return file; });
  let shown = null;
  return {
    // A file that is here already opens in the same moment. A promise would show the waiting words for 0.3 seconds first.
    views: Object.fromEntries(Object.keys(files).map(id => [id, lazy(() => (here[id] ? { then: open => open(here[id]) } : openFile(() => fetchFile(id), () => away() || shown !== id)))])),
    /** The tab on screen, or null. A tab the reader has left never loads the page again under their hands. */
    show(id) { shown = id; },
    /** One after the other, so that they hold nothing up. Not for a reader who asked the browser to save data. */
    async fetchAhead() {
      for (const id of Object.keys(files)) {
        if (away() || navigator.connection?.saveData) return;
        await fetchFile(id).catch(() => {});
      }
    },
  };
}
