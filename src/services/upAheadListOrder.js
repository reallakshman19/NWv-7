import { offerBenefit } from '../utils/offerText.js';
import { coverPrices } from './checkedStoreOffers.js';
import { civicStatus } from '../features/civic/civicProjection.js';
import { isReleaseRoundup } from './upAheadContentRules.js';
import { upAheadDateKey } from './upAheadLifecycle.js';

const SERIOUS = ['severe', 'extreme'];
const URGENT_KINDS = ['weather', 'safety'];
const ENDED = ['Cancelled', 'Resolved / lifted', 'Postponed · new schedule not stated', 'Schedule ended'];

// A warning, or a notice that applies today. These come first and are never folded away.
export function isUrgentNotice(row, now) {
  const status = row.kind || row.impactWindows ? civicStatus(row, now) : '';
  if (ENDED.includes(status)) return false;
  return URGENT_KINDS.includes(row.kind) || row.category === 'weather_alerts'
    || SERIOUS.includes(String(row.severity || '').toLowerCase()) || status === 'Active' || status === 'Scheduled today';
}

/** Urgent notices first; both parts keep their order. */
export function orderAlerts(items, now) {
  const urgent = items.filter(row => isUrgentNotice(row, now));
  return { items: [...urgent, ...items.filter(row => !urgent.includes(row))], urgent: urgent.length };
}

/** Dated films first, then films without a date, then round-ups of many films. Each part keeps its order. */
export function orderReleases(items) {
  const part = item => (isReleaseRoundup(item) ? 2 : upAheadDateKey(item) ? 0 : 1);
  return [0, 1, 2].flatMap(wanted => items.filter(item => part(item) === wanted));
}

// What a card can show decides its part: a price, then a picture or a discount in words, then the rest.
const partOf = row => row.kind === 'flyer' ? 0 : row.kind !== 'store' ? 1 : coverPrices(row.url).length ? 1 : row.image || offerBenefit(row.title) ? 2 : 3;

/** The fullest cards first; within a part one from each shop in turn, so that no shop fills the first page. */
export function mixShops(rows) {
  const turns = new Map();
  const placed = rows.map((row, index) => {
    const part = partOf(row), shop = `${part} ${row.retailerId}`;
    const turn = turns.get(shop) || 0;
    turns.set(shop, turn + 1);
    return { row, part, turn, index };
  });
  return placed.sort((a, b) => a.part - b.part || a.turn - b.turn || a.index - b.index).map(entry => entry.row);
}
