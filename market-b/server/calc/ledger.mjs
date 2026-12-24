/**
 * The trade book. Rows go in, holdings come out: lot by lot, first in, first out, account by account.
 *
 * A row is { id, account, day, kind, key, asset, name, qty, price, charges }.
 *   buy, sip, sell       qty units at price, with charges
 *   dividend             qty × price received, less charges (tax taken at source)
 *   split                each unit becomes qty units
 *   bonus                qty new units for each one held, at no cost, as a lot of its own
 *   charge               qty × price paid for something else, such as the yearly demat fee
 *   deposit, withdraw    money into and out of the account. Only then does an account have cash of its own
 */
export const KINDS = Object.freeze({ buy: 'Buy', sip: 'SIP', sell: 'Sell', dividend: 'Dividend', split: 'Split', bonus: 'Bonus', charge: 'Charge', deposit: 'Money in', withdraw: 'Money out' });
const TINY = 1e-8;

/** Takes units from the oldest lots first. Null when there are not enough. */
export function relieve(lots, qty) {
  const parts = [], rest = [];
  let left = qty;
  for (const lot of lots) {
    if (left <= TINY) { rest.push(lot); continue; }
    const units = lot.qty - left <= TINY ? lot.qty : left, cost = units === lot.qty ? lot.cost : lot.cost * units / lot.qty;
    parts.push({ ...lot, qty: units, cost });
    if (lot.qty - units > TINY) rest.push({ ...lot, qty: lot.qty - units, cost: lot.cost - cost });
    left -= units;
  }
  return left > TINY ? null : { parts, lots: rest };
}
const units = value => Number(value.toFixed(4)).toLocaleString('en-IN', { maximumFractionDigits: 4 });

/** Rows must come in order. */
export function replay(rows) {
  const book = new Map(), accounts = new Map(), sales = [], dividends = [], problems = [];
  const accountOf = name => { if (!accounts.has(name)) accounts.set(name, { name, cash: 0, funded: false, dividends: 0, charges: 0, realized: 0, flows: [] }); return accounts.get(name); };
  for (const row of rows) {
    const own = accountOf(row.account), amount = (row.qty ?? 0) * (row.price ?? 0), charges = row.charges ?? 0, day = row.day;
    if (row.kind === 'deposit' || row.kind === 'withdraw') { const sign = row.kind === 'deposit' ? 1 : -1; own.funded = true; own.cash += sign * amount; own.flows.push({ day, amount: -sign * amount, funding: true }); continue; }
    if (row.kind === 'charge') { own.cash -= amount; own.charges += amount; own.flows.push({ day, amount: -amount }); continue; }
    const id = row.account + '\n' + row.key;
    if (!book.has(id)) book.set(id, { account: row.account, key: row.key, asset: row.asset, name: row.name, qty: 0, cost: 0, lots: [], realized: 0, dividends: 0, flows: [], steps: [], first: day, noCharges: false, broken: false });
    const item = book.get(id);
    if (row.name) item.name = row.name;
    if (['buy', 'sip', 'sell'].includes(row.kind) && (row.charges === null || row.charges === undefined)) item.noCharges = true;
    if (row.kind === 'buy' || row.kind === 'sip') {
      const cost = amount + charges;
      item.lots.push({ id: row.id, day, qty: row.qty, cost }); item.qty += row.qty; item.cost += cost;
      item.flows.push({ day, amount: -cost }); own.cash -= cost;
    } else if (row.kind === 'sell') {
      const taken = relieve(item.lots, row.qty);
      if (!taken) { item.broken = true; problems.push({ id: row.id, key: row.key, text: `${item.name} on ${String(day).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3')}: sells ${units(row.qty)}, but only ${units(item.qty)} were held` }); continue; }
      const net = amount - charges, cost = taken.parts.reduce((sum, part) => sum + part.cost, 0);
      item.lots = taken.lots; item.qty -= row.qty; item.cost -= cost; item.realized += net - cost; own.realized += net - cost;
      item.flows.push({ day, amount: net }); own.cash += net;
      sales.push({ id: row.id, account: row.account, key: row.key, asset: row.asset, name: item.name, day, qty: row.qty, price: row.price, net, cost, gain: net - cost, parts: taken.parts.map(part => ({ bought: part.day, qty: part.qty, cost: part.cost, net: net * part.qty / row.qty })) });
    } else if (row.kind === 'dividend') {
      const net = amount - charges;
      item.dividends += net; own.dividends += net; item.flows.push({ day, amount: net }); own.cash += net; dividends.push({ account: row.account, key: row.key, name: item.name, day, amount: net });
    } else if (row.kind === 'split' || row.kind === 'bonus') {
      if (item.qty <= 0) { problems.push({ id: row.id, key: row.key, text: `${item.name}: a ${row.kind} on a day with nothing held` }); continue; }
      if (row.kind === 'split') { for (const lot of item.lots) lot.qty *= row.qty; item.qty *= row.qty; item.steps.push({ day, times: row.qty }); }
      else { const more = item.qty * row.qty; item.lots.push({ id: row.id, day, qty: more, cost: 0 }); item.qty += more; item.steps.push({ day, times: 1 + row.qty }); }
    }
    if (item.qty < TINY) { item.qty = 0; item.cost = 0; item.lots = []; }
  }
  return { holdings: [...book.values()], accounts: [...accounts.values()], sales, dividends, problems };
}
/** The same share in two accounts becomes one line. Lots stay apart, because tax counts each account by itself. */
export function together(holdings) {
  const out = new Map();
  for (const item of holdings) {
    const held = out.get(item.key);
    if (!held) { out.set(item.key, { ...item, accounts: [item.account], lots: item.lots.map(lot => ({ ...lot, account: item.account })), flows: [...item.flows] }); continue; }
    held.accounts.push(item.account); held.lots.push(...item.lots.map(lot => ({ ...lot, account: item.account }))); held.flows.push(...item.flows);
    for (const name of ['qty', 'cost', 'realized', 'dividends']) held[name] += item[name];
    held.noCharges ||= item.noCharges; held.broken ||= item.broken; held.first = Math.min(held.first, item.first);
  }
  return [...out.values()];
}
/** Price history is adjusted for splits and bonuses, so units held before one count for more. */
export const adjust = (qty, steps, day) => steps.reduce((sum, step) => (step.day > day ? sum * step.times : sum), qty);

/** What the same money, on the same days, would be worth in something else. */
export function sameMoney(flows, priceOn, now) {
  let held = 0;
  for (const flow of flows) { const price = priceOn(flow.day); if (!(price > 0)) return null; held -= flow.amount / price; }
  return now > 0 ? held * now : null;
}
/**
 * The worth of some rows on each of `days`, and the return with the money that came and went taken out of it.
 * `priceOf(key)` gives { on(day) } in rupees, adjusted for splits and bonuses the way price history is.
 */
export function worth(rows, days, priceOf) {
  const { holdings, accounts } = replay(rows), funded = new Set(accounts.filter(item => item.funded).map(item => item.name)), steps = new Map(holdings.map(item => [item.account + '\n' + item.key, item]));
  const size = days.length, moves = new Map(), cash = new Float64Array(size), into = new Float64Array(size), out = new Float64Array(size), value = new Float64Array(size);
  const place = day => { let low = 0, high = size - 1; while (low < high) { const middle = (low + high) >> 1; if (days[middle] >= day) high = middle; else low = middle + 1; } return low; };
  for (const row of rows) {
    const at = place(row.day), amount = (row.qty ?? 0) * (row.price ?? 0), charges = row.charges ?? 0, own = funded.has(row.account);
    const flow = { buy: -(amount + charges), sip: -(amount + charges), sell: amount - charges, dividend: amount - charges, charge: -amount, deposit: amount, withdraw: -amount }[row.kind];
    if (row.kind === 'deposit' || row.kind === 'withdraw') { if (flow > 0) into[at] += flow; else out[at] -= flow; cash[at] += flow; }
    else if (flow !== undefined) { if (own) cash[at] += flow; else if (flow < 0) into[at] -= flow; else out[at] += flow; }
    if (!['buy', 'sip', 'sell'].includes(row.kind)) continue;
    const held = steps.get(row.account + '\n' + row.key), units = adjust(row.qty, held.steps, row.day) * (row.kind === 'sell' ? -1 : 1);
    if (!moves.has(row.key)) moves.set(row.key, []);
    moves.get(row.key).push([at, units, amount / row.qty / adjust(1, held.steps, row.day)]);
  }
  for (const [key, list] of moves) {
    const price = priceOf(key); let units = 0, next = 0, paid = null;
    for (let index = 0; index < size; index += 1) {
      while (next < list.length && list[next][0] === index) { units += list[next][1]; paid = list[next][2]; next += 1; }
      if (units > TINY) value[index] += units * (price.on(days[index]) ?? paid);
    }
  }
  let money = 0, before = 0, level = 1;
  return days.map((day, index) => {
    money += cash[index]; const worthNow = value[index] + money, base = before + into[index];
    const step = base > 1 ? (worthNow + out[index]) / base - 1 : 0;
    level *= 1 + step; before = worthNow;
    return { day, value: worthNow, into: into[index], out: out[index], step, level };
  });
}
/** One line a calendar year, the newest first. */
export function worthByYear(line) {
  const years = new Map();
  for (let index = 0; index < line.length; index += 1) {
    const row = line[index], year = Math.floor(row.day / 10_000);
    if (!years.has(year)) years.set(year, { year, start: line[index - 1]?.value ?? 0, from: line[index - 1]?.day ?? row.day, into: 0, out: 0, level: line[index - 1]?.level ?? 1 });
    const own = years.get(year); own.into += row.into; own.out += row.out; own.end = row.value; own.to = row.day; own.last = row.level;
  }
  return [...years.values()].map(({ level, last, ...row }) => ({ ...row, gain: row.end + row.out - row.start - row.into, value: row.start || row.into ? last / level - 1 : null })).reverse();
}
/** How much a line moves when another moves by one, from the steps of the last `count` days. */
export function moveWith(steps, others, count = 248) {
  const pairs = steps.map((step, index) => [step, others[index]]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b)).slice(-count);
  if (pairs.length < 60) return null;
  const mean = at => pairs.reduce((sum, pair) => sum + pair[at], 0) / pairs.length, a = mean(0), b = mean(1);
  const spread = pairs.reduce((sum, pair) => sum + (pair[1] - b) ** 2, 0);
  return spread ? pairs.reduce((sum, pair) => sum + (pair[0] - a) * (pair[1] - b), 0) / spread : null;
}
