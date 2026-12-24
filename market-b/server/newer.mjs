/** The downloaded version looks once a day whether a newer one is out. A copy that runs from the code has no packaged.json and never asks. */
import fs from 'node:fs';
import { DESKTOP_LABEL, FAMILY_SITE, SITE_BRANCH, storeFile } from '../../src/config/publicStore.js';
import { request, SourceError, toJson } from './net.mjs';

const read = () => { try { return JSON.parse(fs.readFileSync(new URL('../packaged.json', import.meta.url), 'utf8')); } catch { return null; } };
const isLabel = value => /^[0-9a-f]{16}$/.test(value?.id) && Number.isFinite(Date.parse(value.built));

export function createNewer({ store, fetchImpl = fetch, mine = read() }) {
  return {
    packaged: isLabel(mine),
    async look() {
      const reply = await request(storeFile(DESKTOP_LABEL, SITE_BRANCH), { fetchImpl, maxBytes: 10_000 });
      if (reply.status !== 200) throw new SourceError('The download page answered ' + reply.status, { status: reply.status });
      const latest = toJson(reply.bytes);
      if (!isLabel(latest)) throw new SourceError('The download page gave no version');
      store.putDoc('release', 'latest', { version: latest.id, built: new Date(latest.built).toISOString() });
      return latest.id === mine.id ? 'This is the newest' : 'A newer one is out';
    },
    /** Null unless a newer one is known. */
    found() {
      const latest = isLabel(mine) ? store.doc('release', 'latest') : null;
      return latest && latest.version !== mine.id && Date.parse(latest.built) > Date.parse(mine.built) ? { built: latest.built, page: FAMILY_SITE + '#/market-b' } : null;
    },
  };
}
