// Puts the built site on the "site" branch of the public repository, where GitHub Pages
// serves it for family and friends. Nothing there may name this project or its owner, so
// everything is searched first, and one find stops it all.
//   node scripts/publish_family_site.mjs dist [folder with market-desktop.zip]
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESKTOP_FILE, DESKTOP_LABEL, FAMILY_SITE, SITE_BRANCH } from '../src/config/publicStore.js';
import { SHARED_PATH, SHARED_START } from '../src/market-s/data/shared.js';
import { prepareRelease } from './prepare_netlify_release.mjs';
import { openStore, reportFailure, storeUrl } from './public_store.mjs';

/** GitHub builds a branch at most ten times an hour. New data can wait a little, a change of the app doesn't. */
const GAP = 10 * 60_000;
const AUTOMATIC = ['workflow_run', 'schedule'];

export async function publishSite({ url, key = '', site, desktop = null, event = 'push', clock = Date.now }) {
  if ([DESKTOP_FILE, DESKTOP_LABEL].some(name => existsSync(join(site, name)))) throw new Error('The build already holds a download. Only a checked one may go there');
  await prepareRelease(site);
  const store = openStore(url, key);
  try {
    const before = store.look(SITE_BRANCH);
    if (before && !desktop && AUTOMATIC.includes(event) && clock() - before.at < GAP) return { site: 'waits', shared: 'kept' };
    if (desktop) {
      const label = JSON.parse(readFileSync(join(desktop, DESKTOP_LABEL), 'utf8'));
      if (createHash('sha256').update(readFileSync(join(desktop, DESKTOP_FILE))).digest('hex') !== label.sha256) throw new Error('The download does not match its label');
      for (const name of [DESKTOP_FILE, DESKTOP_LABEL]) copyFileSync(join(desktop, name), join(site, name));
    }
    // Without this file GitHub would leave out folders it thinks are its own.
    writeFileSync(join(site, '.nojekyll'), '');
    const changed = store.replace(SITE_BRANCH, site, { before, keep: desktop ? [] : [DESKTOP_FILE, DESKTOP_LABEL] });
    store.update();
    // The owner looks after this file from here on.
    const shared = store.read(SHARED_PATH) !== null ? 'kept' : store.save({ [SHARED_PATH]: SHARED_START }) ? 'started' : 'later';
    return { site: changed ? 'published' : 'unchanged', shared };
  } finally { store.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [site, desktop] = process.argv.slice(2), key = process.env.TOPIC_STORE_TOKEN;
  if (!key) console.log('::notice::TOPIC_STORE_TOKEN is not set, so there is no family site. See docs/operations/FAMILY_SITE.md.');
  else {
    try {
      const result = await publishSite({ url: storeUrl, key, site: resolve(site), desktop: desktop ? resolve(desktop) : null, event: process.env.GITHUB_EVENT_NAME });
      console.log({ published: `Published for ${FAMILY_SITE}`, unchanged: 'Nothing changed.', waits: 'Published less than ten minutes ago. The next run takes this along.' }[result.site] + (result.shared === 'started' ? ' The file with shared lists is started too.' : ''));
    } catch (error) { reportFailure('The family site was not published', error, { quiet: AUTOMATIC }); }
  }
}
