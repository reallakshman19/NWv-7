/** Words for the bottom line and the Status pop-up. */
import { METALS } from '../data/metals.js';
import { describeItem } from '../refresh/sourcePlan.js';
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
/** What takes the place of a provider's boxes, for the Status pop-up. */
const INSTEAD = {
  'plenitude-nse-indices': 'TradingView, and index funds for NIFTY', 'tradingview-market-info': 'Index fund for SENSEX, links for the rest',
  'trendlyne-widgets': 'NSE page', 'alpha-nifty-heatmap': 'SENSEX heatmap',
};
/** The other sources of the same figure, in the order they are asked. */
export function insteadOf(id, item) {
  if (INSTEAD[id]) return INSTEAD[id];
  const others = (describeItem(item)?.sources ?? []).filter(source => source.id !== id).map(source => source.label);
  return others.length ? others.join(', then ') : 'The last figure stays';
}

/** A source last used half a day ago says nothing about now. */
const MINUTE = 60_000;
const isRecent = (row, now) => now - Math.max(row.okAt ?? 0, row.failedAt ?? 0) < 12 * 3_600_000;
export const isOk = row => (row.okAt ?? 0) >= (row.failedAt ?? 0);

/** One line for the bottom of the page. It names only what is older than it should be. */
export function summarizeStatus(snapshot, widgets, now, online = true) {
  if (!online) return { text: 'Offline, so no source is asked.', late: [], busy: false };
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

/**
 * The one line above the figures, or null while all is well. `boxes` counts whose boxes the open view holds:
 * a provider that is missing somewhere else is no news here.
 */
export function noticeFor({ snapshot, widgets, boxes, online, now }) {
  const newest = Math.max(0, ...Object.values(snapshot.items).map(state => state.okAt ?? 0));
  if (!online) return { kind: 'offline', text: `You are offline. ${newest ? `The figures here are from ${formatWhen(newest, now)} or before.` : 'Nothing has been read yet.'} They renew by themselves once you are back.` };
  const down = Object.entries(widgets).filter(([id, row]) => boxes[id] > 0 && !isOk(row) && now - row.failedAt < 30 * MINUTE).map(([, row]) => row.label);
  if (down.length > 1) return { kind: 'blocked', text: `${down.slice(0, -1).join(', ')} and ${down.at(-1)} do not answer. An ad blocker, a private DNS or this network can stop them. Rates, gold, funds and headlines do not need them.` };
  if (down.length) return { kind: 'down', text: `${down[0]} does not answer. Each box says what it shows instead.` };
  const sources = Object.values(snapshot.sources).filter(row => isRecent(row, now));
  if (sources.length > 1 && !sources.some(isOk)) return { kind: 'silent', text: `No source answers. ${newest ? `The figures here are from ${formatWhen(newest, now)} or before.` : 'The internet connection may be down.'}` };
  return null;
}

export function sourceRows(snapshot, widgets) {
  const rows = Object.entries(snapshot.sources).map(([id, row]) => ({ id, ...row, use: itemName(row.item, snapshot.items[row.item]), instead: insteadOf(id, row.item) }));
  for (const [id, row] of Object.entries(widgets)) {
    rows.push({ id, ...row, use: USES[id] ?? 'Widget', instead: insteadOf(id), okText: (row.drawn ? 'OK' : 'loaded') + (row.took >= 1_000 ? ` in ${Math.round(row.took / 1_000)} s` : '') });
  }
  return rows.sort((a, b) => Number(isOk(a)) - Number(isOk(b)) || a.label.localeCompare(b.label));
}
