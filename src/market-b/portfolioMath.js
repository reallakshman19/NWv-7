/** What the portfolio pages work out themselves: live worth, and what to buy to reach a target. */
/** Prices a holding again from the live line. The server says which prices make it up, for example gold by weight. */
export function liveHoldings(holdings, quote) {
  const rows = holdings.map(row => {
    const quotes = row.feed?.keys.length ? row.feed.keys.map(quote) : null, whole = quotes?.every(item => item?.ltp > 0), of = name => quotes.reduce((all, item) => all * item[name], row.feed.times);
    const price = whole ? of('ltp') : row.price, prev = whole ? (quotes.every(item => item.prev > 0) ? of('prev') : null) : row.prev, value = price === null || row.broken ? null : row.qty * price;
    return { ...row, price, prev, value, gain: value === null || row.paid === null ? null : value - row.paid, gainShare: value === null || !(row.paid > 0) ? null : (value / row.paid - 1) * 100, move: prev > 0 && price ? (price / prev - 1) * 100 : null, today: prev > 0 && value !== null ? row.qty * (price - prev) : null };
  });
  const total = sum(rows, 'value');
  return rows.map(row => ({ ...row, weight: row.value === null || !(total > 0) ? null : row.value / total * 100 }));
}
export const sum = (rows, name) => rows.reduce((all, row) => all + (row[name] ?? 0), 0);
export function totalsOf(rows) {
  const costed = rows.filter(row => row.gain !== null), paid = sum(costed, 'paid'), gain = sum(costed, 'gain');
  return { value: sum(rows, 'value'), paid, gain, share: paid > 0 ? gain / paid * 100 : null, today: sum(rows, 'today') };
}
export function mixOf(rows, targets = {}) {
  const total = sum(rows, 'value'), names = [...new Set([...rows.filter(row => row.value !== null).map(row => row.mix), ...Object.keys(targets).filter(name => targets[name] > 0)])];
  return names.map(name => { const value = sum(rows.filter(row => row.mix === name), 'value'); return { key: name, name, value, share: total > 0 ? value / total * 100 : 0, target: targets[name] ?? 0 }; }).sort((a, b) => b.value - a.value || b.target - a.target);
}
/** The largest loss a sale can bring now. The oldest units of an account always go first, so a newer loss may need older units sold too. */
export function lossesToUse(open) {
  const groups = new Map(), out = [];
  for (const lot of open) if (lot.gain !== null) { const id = lot.key + '\n' + lot.account; if (!groups.has(id)) groups.set(id, []); groups.get(id).push(lot); }
  for (const [key, lots] of groups) {
    let run = { qty: 0, short: 0, long: 0, loss: 0 }, best = null;
    lots.forEach((lot, index) => { run = { qty: run.qty + lot.qty, short: run.short + (lot.long ? 0 : lot.gain), long: run.long + (lot.long ? lot.gain : 0), loss: run.loss + lot.gain, all: index === lots.length - 1 }; if (run.loss < (best?.loss ?? -1)) best = run; });
    if (best) out.push({ key, holding: lots[0].key, symbol: lots[0].symbol, account: lots[0].account, ...best });
  }
  return out.sort((a, b) => a.loss - b.loss);
}
/** How much to move into or out of each group. With `buyOnly` nothing is sold: new money goes where the gap is widest. */
export function rebalance(mix, added = 0, buyOnly = false) {
  const total = sum(mix, 'value') + added, rows = mix.map(row => ({ ...row, move: row.target / 100 * total - row.value }));
  if (!buyOnly) return rows;
  const gaps = rows.reduce((all, row) => all + Math.max(0, row.move), 0);
  return rows.map(row => ({ ...row, move: gaps > 0 ? Math.max(0, row.move) * Math.min(1, added / gaps) : 0 }));
}
