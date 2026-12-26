/**
 * Tax on gains by Indian tax year, April to March. An estimate: without surcharge, cess, or the
 * special price of 31 January 2018. Every rate here can be changed on the page.
 */
export const TAX_KINDS = Object.freeze({ equity: 'Shares, trusts and equity funds', listed: 'Bonds, gold and other ETFs on the exchange', other: 'Gold, silver and other funds', debt: 'Debt funds', coin: 'Coins', none: 'Not counted' });
export const TAX_RULES = Object.freeze({ slab: 30, free: 125_000, equityMonths: 12, equityShort: 20, equityLong: 12.5, listedMonths: 12, otherMonths: 24, otherLong: 12.5, coin: 30 });
/** Sales before 23 July 2024 fall under the older rates for shares. */
const NEW_RATES = 20_240_723, DEBT_CHANGE = 20_230_401, KEEP_YEARS = 8;

export const taxYear = day => Math.floor(day / 10_000) - (Math.floor(day / 100) % 100 < 4 ? 1 : 0);
export const taxYearName = year => `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
export function addMonths(day, months) {
  const date = new Date(Date.UTC(Math.floor(day / 10_000), Math.floor(day / 100) % 100 - 1 + months, 1)), last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  return date.getUTCFullYear() * 10_000 + (date.getUTCMonth() + 1) * 100 + Math.min(day % 100, last);
}
/** How one lot is taxed if it is sold on `day`. `turns` is the first day on which it counts as long-term. */
export function lotTax(kind, bought, day, rules = TAX_RULES) {
  if (kind === 'none') return null;
  // A loss on a coin can't be set against anything.
  if (kind === 'coin') return { long: false, rate: rules.coin, free: false, turns: null, alone: true };
  if (kind === 'debt' && bought >= DEBT_CHANGE) return { long: false, rate: rules.slab, free: false, turns: null };
  const turns = nextDay(addMonths(bought, kind === 'equity' ? rules.equityMonths : kind === 'listed' ? rules.listedMonths : rules.otherMonths)), long = day >= turns;
  if (kind === 'equity') { const old = day < NEW_RATES; return { long, rate: long ? (old ? 10 : rules.equityLong) : old ? 15 : rules.equityShort, free: long, turns }; }
  return { long, rate: long ? rules.otherLong : rules.slab, free: false, turns };
}
function nextDay(day) { const date = new Date(Date.UTC(Math.floor(day / 10_000), Math.floor(day / 100) % 100 - 1, day % 100 + 1)); return Number(date.toISOString().slice(0, 10).replaceAll('-', '')); }

/** Every lot sold, with its gain and how it is taxed. */
export const lotsSold = (sales, kindOf, rules) => sales.flatMap(sale => sale.parts.map(part => ({ key: sale.key, name: sale.name, account: sale.account, sold: sale.day, ...part, gain: part.net - part.cost, kind: kindOf(sale), tax: lotTax(kindOf(sale), part.bought, sale.day, rules) })).filter(part => part.tax));

/** Takes a loss off gains, the most heavily taxed first, and returns what is left of it. */
function useLoss(loss, pots) {
  for (const pot of [...pots].sort((a, b) => Number(a.free) - Number(b.free) || b.rate - a.rate)) { const used = Math.min(loss, Math.max(0, pot.gain)); pot.gain -= used; loss -= used; }
  return loss;
}
/**
 * One line a tax year. A short-term loss can be set against any gain, a long-term loss only against
 * long-term gains. What is left can be used for eight more years.
 */
export function taxYears(lots, rules = TAX_RULES) {
  const years = [...new Set(lots.map(lot => taxYear(lot.sold)))].sort((a, b) => a - b), out = [];
  let carried = [];
  for (let year = years[0]; year <= years.at(-1); year += 1) {
    const mine = lots.filter(lot => taxYear(lot.sold) === year), pots = { short: new Map(), long: new Map() };
    const alone = mine.filter(lot => lot.tax.alone).map(lot => ({ rate: lot.tax.rate, gain: Math.max(0, lot.gain) }));
    for (const lot of mine.filter(each => !each.tax.alone)) {
      const side = pots[lot.tax.long ? 'long' : 'short'], id = lot.tax.rate + '|' + lot.tax.free;
      if (!side.has(id)) side.set(id, { rate: lot.tax.rate, free: lot.tax.free, gain: 0 });
      side.get(id).gain += lot.gain;
    }
    const short = [...pots.short.values()], long = [...pots.long.values()], sum = list => list.reduce((total, lot) => total + lot.gain, 0);
    const lossOf = list => list.reduce((total, pot) => { const loss = Math.max(0, -pot.gain); if (loss) pot.gain = 0; return total + loss; }, 0);
    let shortLoss = useLoss(lossOf(short), short), longLoss = useLoss(lossOf(long), long);
    shortLoss = useLoss(shortLoss, long);
    carried = carried.filter(item => year - item.year <= KEEP_YEARS);
    let usedOld = 0;
    for (const item of carried) { const before = item.short + item.long; item.short = useLoss(useLoss(item.short, short), long); item.long = useLoss(item.long, long); usedOld += before - item.short - item.long; }
    if (shortLoss > 0.005 || longLoss > 0.005) carried.push({ year, short: shortLoss, long: longLoss });
    carried = carried.filter(item => item.short + item.long > 0.005);
    let free = year >= 2024 ? rules.free : 100_000, freeUsed = 0;
    for (const pot of long.filter(item => item.free).sort((a, b) => b.rate - a.rate)) { const used = Math.min(free, pot.gain); pot.gain -= used; free -= used; freeUsed += used; }
    const all = [...short, ...long, ...alone];
    out.push({ year, name: taxYearName(year), short: sum(mine.filter(lot => !lot.tax.long)), long: sum(mine.filter(lot => lot.tax.long)), freeUsed, freeLeft: free, usedOld, taxed: all.reduce((total, pot) => total + pot.gain, 0), tax: all.reduce((total, pot) => total + pot.gain * pot.rate / 100, 0), sales: mine.length, left: { short: carried.reduce((total, item) => total + item.short, 0), long: carried.reduce((total, item) => total + item.long, 0) } });
  }
  return out;
}
