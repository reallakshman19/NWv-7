/** Words for the bottom line and the Status pop-up. */
import { METALS } from '../data/metals.js';
import { formatWhen } from './format.js';

const NAMES = {
  rates: 'Currency', daystart: 'Gold day change', crypto: 'Crypto', shared: 'Shared lists', policy: 'Policy rates', inflation: 'Inflation', growth: 'GDP growth',
  'news:pulse': 'News', 'news:mint': 'News', 'news:line': 'News', 'news:rbi': 'RBI releases', 'news:official': 'Official releases',
};
export function itemName(id, state) {
  if (NAMES[id]) return NAMES[id];
  const [kind, code] = id.split(':');
  if (kind === 'metal') return METALS[code]?.name.replace(' 24K', '') ?? 'Metal';
  return state?.value?.name ?? 'Fund ' + code;
}

const USES = {
  'plenitude-nse-indices': 'NIFTY, sectors, movers, IPOs', 'tradingview-market-info': 'SENSEX, world, charts',
  'trendlyne-widgets': 'Stock scores', 'alpha-nifty-heatmap': 'Heatmap',
};
/** A source last used half a day ago says nothing about now. */
const isRecent = (row, now) => now - Math.max(row.okAt ?? 0, row.failedAt ?? 0) < 12 * 3_600_000;
export const isOk = row => (row.okAt ?? 0) >= (row.failedAt ?? 0);

/** One line for the bottom of the page. It names only what is older than it should be. */
export function summarizeStatus(snapshot, widgets, now) {
  const rows = [...Object.values(snapshot.sources), ...Object.values(widgets)].filter(row => isRecent(row, now));
  const items = Object.entries(snapshot.items);
  const late = items.filter(([, state]) => state.failures > 0);
  const disputed = items.filter(([, state]) => state.disputed);
  const ok = rows.filter(isOk).length;
  const parts = rows.length ? [`${ok} of ${rows.length} sources OK.`] : [items.length || Object.keys(widgets).length ? 'Getting the first answers.' : 'No live figures on this page.'];
  for (const [id, state] of late.slice(0, 2)) {
    parts.push(state.value == null ? `${itemName(id, state)}: no answer yet.` : `${itemName(id, state)}: showing ${formatWhen(state.okAt, now)}.`);
  }
  if (late.length > 2) parts.push(`${late.length - 2} more in Status.`);
  for (const [id, state] of disputed.slice(0, 1)) parts.push(`${itemName(id, state)}: ${state.disputed} gives a different figure.`);
  return { text: parts.join(' '), late, busy: items.some(([, state]) => state.busy) };
}

export function sourceRows(snapshot, widgets) {
  const rows = Object.entries(snapshot.sources).map(([id, row]) => ({ id, ...row, use: itemName(row.item, snapshot.items[row.item]) }));
  for (const [id, row] of Object.entries(widgets)) {
    rows.push({ id, ...row, use: USES[id] ?? 'Widget', okText: (row.drawn ? 'OK' : 'loaded') + (row.took >= 1_000 ? ` in ${Math.round(row.took / 1_000)} s` : '') });
  }
  return rows.sort((a, b) => Number(isOk(a)) - Number(isOk(b)) || a.label.localeCompare(b.label));
}
