import checked from '../config/checkedStoreOffers.json' with { type: 'json' };
import { endOfDay } from '../utils/offerText.js';

const DAY = 86400000;

/** Shops and malls whose offers a person read, in the shape of a source. */
export const CHECKED_LISTS = checked.lists.map(({ id, name, city, url, checkedOn }) => ({ id, name, url, checkedOn, cities: [city], channels: ['offline'] }));

/** Their offers that still run. Without a new check, a row goes after `showDays`. */
export function checkedStoreOffers(now, { lists, showDays } = checked) {
  return lists.flatMap(list => list.offers.map(row => {
    const checkedAt = Date.parse(`${list.checkedOn}T00:00:00Z`) - list.offsetMinutes * 60000;
    const validUntil = endOfDay(row.lastDay, list.offsetMinutes);
    return { id: `checked-${list.id}-${row.url.split('/').pop()}`, kind: 'store', byHand: true, retailerId: list.id, retailer: list.name, market: list.market,
      cities: [list.city], city: list.city, channel: 'offline', shop: row.shop || list.name, title: row.title, sells: row.kind || null, note: null, url: row.url,
      checkedAt, checkedOn: list.checkedOn, endDateKey: row.lastDay, validUntil, expiresAt: Math.min(validUntil, checkedAt + showDays * DAY) };
  })).filter(row => row.checkedAt <= now && row.expiresAt > now);
}

/** Prices a person read on a flyer's front page, for the flyer with this address. */
export const coverPrices = (url, { covers } = checked) => covers?.[url]?.items || [];
