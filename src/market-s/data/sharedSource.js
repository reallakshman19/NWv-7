import { getText } from './http.js';
import { SHARED_MAX_BYTES, SHARED_URL, readShared } from './shared.js';

/** Only stocks and funds: scans and layouts are for Market(Desktop). No file yet is the same as an empty one. */
export const sharedSource = {
  id: 'shared-lists', label: 'Shared lists',
  async load({ signal, now }) {
    const text = await getText('shared-lists', SHARED_URL, signal, SHARED_MAX_BYTES).catch(error => { if (error.status === 404) return ''; throw error; });
    const { stocks, funds } = readShared(text);
    return { at: now, stocks, funds };
  },
};
