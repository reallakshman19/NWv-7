/** What the option chain shows, and how its figures read. */
import { formatNumber } from '../format.js';

export const LEG = { oi: ['OI', 'count'], oiChange: ['OI chg', 'change'], v: ['Volume', 'count'], iv: ['IV', 'number'], delta: ['Delta', 'number'], theta: ['Theta', 'number'], gamma: ['Gamma', 'number'], vega: ['Vega', 'number'], change: ['Chg', 'change'], ltp: ['LTP', 'price'] };
const figure = {
  oiChange: leg => (leg.oiPrev > 0 && leg.oi !== null ? (leg.oi / leg.oiPrev - 1) * 100 : null), change: leg => (leg.prev > 0 && leg.ltp > 0 ? (leg.ltp / leg.prev - 1) * 100 : null),
};
export const legValue = (leg, id) => (figure[id] ? figure[id](leg) : leg[id]);
export const LEG_CHOICES = Object.freeze(Object.entries(LEG).map(([id, [label]]) => [id, label]));

export function chainRows({ strikes }) { return strikes.map(row => ({ key: String(row.strike), ...row })); }
export function chainColumns(columns) {
  const side = (name, label) => columns.map(id => ({ id: name + id, label: `${label} ${LEG[id][0]}`, get: row => legValue(row[name], id) }));
  return [...side('call', 'Call'), { id: 'strike', label: 'Strike', get: row => row.strike }, ...side('put', 'Put').reverse()];
}
export function chainFacts(figures) {
  return [['Put-call ratio', formatNumber(figures.pcr, 2)], ['Max pain', formatNumber(figures.maxPain, 0)], ['Most puts', formatNumber(figures.mostPuts, 0)], ['Most calls', formatNumber(figures.mostCalls, 0)], ['Price of both at the money', formatNumber(figures.straddle, 1)], ['IV at the money', figures.atmIv === null ? null : formatNumber(figures.atmIv, 1)]];
}
