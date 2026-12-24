/**
 * Lists the owner shares with family and friends: one public text file, edited by hand on GitHub.
 * It holds names of stocks and funds, scans and layouts. Never prices, quantities or anything personal.
 */
import { storeEditPage, storeFile } from '../../config/publicStore.js';

export const SHARED_PATH = 'market/shared.txt';
export const SHARED_URL = storeFile(SHARED_PATH);
export const SHARED_EDIT_PAGE = storeEditPage(SHARED_PATH);
export const SHARED_MAX_BYTES = 200_000;
const MAX_GROUPS = 40, MAX_ENTRIES = 200;

export const SHARED_START = `# Lists for everyone who uses the app.
# Anyone can read this file and its earlier versions. Write only names of
# stocks and funds here, never quantities, amounts or people's names.
#
# A line in square brackets starts a list. Remove the # in front to try these:
#
# [Stocks: Large companies]
# RELIANCE, INFY, HDFCBANK
#
# [Funds: To compare]
# 122639 the number is the fund's AMFI code, words after it are ignored
#
# For Market(Desktop) only. Data > Shared there writes these for you:
# [Scan: Strong and busy]
# CHANGE > 2 and VOLUME_X > 2
`;

const HEADING = /^\[\s*(stocks|funds|scan|screen|layout)\s*:\s*([^\]]+?)\s*\]$/i;
const PLACE = { stocks: 'stocks', funds: 'funds', scan: 'scans', screen: 'scans', layout: 'layouts' };
const symbolsIn = line => line.toUpperCase().split(/[\s,;]+/).map(word => word.replace(/^NSE:/, '')).filter(word => /^[A-Z0-9][A-Z0-9&-]{0,19}$/.test(word));
const codeIn = line => /^\d{3,8}(?=\D|$)/.exec(line)?.[0];
const objectIn = line => { try { const value = JSON.parse(line); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; } };

/** { stocks: [{ name, items }], funds: [{ name, items }], scans: [{ name, value }], layouts: [{ name, value }] }. Lines it can't read are left out. */
export function readShared(text) {
  const found = { stocks: [], funds: [], scans: [], layouts: [] };
  let open = null;
  for (const raw of String(text ?? '').slice(0, SHARED_MAX_BYTES).split(/\r?\n/)) {
    const line = raw.normalize('NFKC').trim();
    if (!line || line.startsWith('#')) continue;
    const heading = HEADING.exec(line);
    if (heading) {
      const kind = heading[1].toLowerCase(), rows = found[PLACE[kind]], name = heading[2].slice(0, 60);
      open = rows.find(row => row.name === name) ?? null;
      if (!open && rows.length < MAX_GROUPS) rows.push(open = { name, kind, items: [], value: null });
    } else if (open?.kind === 'stocks') open.items.push(...symbolsIn(line));
    else if (open?.kind === 'funds') open.items.push(...[codeIn(line)].filter(Boolean));
    else if (open && !open.value) open.value = line.startsWith('{') ? objectIn(line) : open.kind === 'layout' ? null : { rule: line };
  }
  const listed = rows => rows.map(({ name, items }) => ({ name, items: [...new Set(items)].slice(0, MAX_ENTRIES) })).filter(row => row.items.length);
  const valued = rows => rows.filter(row => row.value).map(({ name, kind, value }) => ({ name, value: kind === 'screen' ? { ...value, screen: true } : value }));
  return { stocks: listed(found.stocks), funds: listed(found.funds), scans: valued(found.scans), layouts: valued(found.layouts) };
}
