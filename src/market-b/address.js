/** Small things several pages share: percent, where a symbol opens, and a ready-filled alert. */
export const percent = value => (value === null || value === undefined ? null : value * 100);
export const encoded = key => encodeURIComponent(key ?? '');
export const isShare = key => /_EQ\|/.test(key ?? '');
export const isFund = key => String(key ?? '').startsWith('FUND|');
export const fundCode = key => key.slice(5);
/** Where a symbol is best looked at from the long-term pages. */
export const pageOf = key => (isFund(key) ? { tab: 'funds', sub: 'fund', item: fundCode(key) } : isShare(key) ? { tab: 'invest', sub: 'stock', item: key } : { tab: 'day', sub: 'live' });
/** Opens the alert form with these answers filled in. */
export const alertAbout = draft => ({ tab: 'alerts', sub: 'rules', item: 'new:' + JSON.stringify(draft) });
export function readDraft(item) {
  if (item?.startsWith('scan:')) return { scope: 'scan', target: item.slice(5), repeat: 'every' };
  if (!item?.startsWith('new:')) return null;
  try { const { scope, target, rule, repeat, name, official } = JSON.parse(item.slice(4)); return { scope, target, rule: rule ?? 'PRICE > 100', repeat: repeat ?? 'once', name: name ?? '', ...(official ? { official: true } : {}) }; } catch { return null; }
}
/** The start of a period as a day number, for example 20231222. */
export function dayBefore(years, now) {
  if (!years) return 0;
  const date = new Date(now + 330 * 60_000); date.setUTCMonth(date.getUTCMonth() - Math.round(years * 12));
  return Number(date.toISOString().slice(0, 10).replaceAll('-', ''));
}
export const PERIODS = Object.freeze([[0.5, '6M'], [1, '1Y'], [3, '3Y'], [5, '5Y'], [10, '10Y'], [0, 'Max']]);
