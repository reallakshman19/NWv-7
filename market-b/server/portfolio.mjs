/** Your holdings: the trade book, today's worth, returns, tax, imports and the dividends you may have missed. */
import { calcXirr } from '../../src/market/math/xirrSolver.js';
import { formatDay } from '../../src/market-s/ui/format.js';
import { KARATS } from '../../src/market-s/data/holdings.js';
import { CURRENCIES } from '../../src/market-s/data/rates.js';
import { falls } from './calc/line.mjs';
import { csvRows, joinFills, readFile } from './calc/importFile.mjs';
import { KINDS, moveWith, relieve, replay, sameMoney, together, worth, worthByYear } from './calc/ledger.mjs';
import { lotsSold, lotTax, TAX_KINDS, TAX_RULES, taxYear, taxYearName, taxYears } from './calc/tax.mjs';
import { taxedLikeShares } from './calc/fundKinds.mjs';
import { dayNumber, dayText } from './clock.mjs';
import { NIFTY, paperOf } from './symbols.mjs';

export const MIXES = Object.freeze(['Stocks', 'Equity funds', 'Mixed funds', 'Debt', 'Overseas', 'Gold', 'Cash', 'Coins', 'Other']);
const CASH = 'CASH|INR', DOLLAR = 'FX|USD/INR', FIRST_KIND = new Set(['split', 'bonus']), MONEY = new Set(['charge', 'deposit', 'withdraw']);
const DEBT_NAME = /liquid|gilt|g-?sec|bond|sdl|1d rate|overnight|money market/i, ABROAD_NAME = /nasdaq|s&p 500|hang seng|nyse|msci|japan|taiwan|china/i;
const INDICES = ['Nifty 50', 'Nifty 500', 'Nifty Next 50', 'NIFTY MIDCAP 150', 'NIFTY SMLCAP 250', 'NIFTY BANK'];
const refuse = message => { throw Object.assign(new Error(message), { status: 400 }); };
const docId = key => key.replace(/[^\w-]+/g, '-').slice(0, 60);
/** How bonds and trusts count. Trusts are taxed like shares, listed bonds like gold funds on the exchange. */
const PAPER_AS = { 'Gold bond': ['Gold', 'listed'], 'Property trust': ['Other', 'equity'], 'Infrastructure trust': ['Other', 'equity'], 'Partly paid share': ['Stocks', 'equity'] };
const cleanText = (value, most) => String(value ?? '').replace(/[<>"\\\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most);

export function createPortfolio({ store, clock, symbols, live, history, funds, fundBook, companies, log = () => {} }) {
  let version = 0, held = null, upload = null;
  const memory = new Map();
  /** Remembers a slow answer for a while, or until a trade changes. */
  const remember = (name, ms, work) => {
    const kept = memory.get(name);
    if (kept && kept.version === version && clock.now() - kept.at < ms) return kept.value;
    const value = work(); memory.set(name, { version, at: clock.now(), value });
    if (value?.catch) value.catch(() => memory.delete(name));
    return value;
  };

  // ---- what a holding is ----
  const about = new Map();
  /** A split gives a share a new number (ISIN). The name stays, so the old number still finds it. */
  function keyNow(row) {
    if (!/_EQ\|/.test(row.key) || symbols.get(row.key)) return row.key;
    return (row.key.startsWith('BSE') ? symbols.onBse(row.name) : symbols.bySymbol(row.name))?.key ?? row.key;
  }
  function describe(key, name = '') {
    const own = store.doc('holding', docId(key)), row = symbols.get(key), [kind, code] = key.split('|');
    const out = { key, symbol: row?.symbol ?? (name || code), name: row?.name ?? name ?? code, asset: 'other', unit: '', feed: null, mix: 'Other', tax: 'other', isin: row?.isin ?? null, digits: 2 };
    const paper = paperOf(row);
    if (paper) { const [mix, tax] = PAPER_AS[paper] ?? ['Debt', 'listed']; Object.assign(out, { asset: 'share', feed: { keys: [key], times: 1 }, mix, tax }); }
    else if (/_EQ$/.test(kind)) {
      const isFund = /^INF/.test(row?.isin ?? code), text = `${row?.symbol ?? ''} ${row?.name ?? ''}`, metal = /gold|silver/i.test(text), debt = DEBT_NAME.test(text), abroad = ABROAD_NAME.test(text);
      Object.assign(out, { asset: isFund ? 'etf' : 'share', feed: { keys: [key], times: 1 }, mix: !isFund ? 'Stocks' : metal ? 'Gold' : debt ? 'Debt' : abroad ? 'Overseas' : 'Equity funds', tax: !isFund ? 'equity' : metal || abroad ? 'listed' : debt ? 'debt' : 'equity' });
    } else if (kind === 'FUND') {
      const { group, fundKind } = row ?? {}, likeShares = row && taxedLikeShares(group, fundKind), metal = /gold|silver/i.test(fundKind ?? ''), debt = group === 'Debt' || fundKind === 'Debt';
      Object.assign(out, { asset: 'fund', feed: { keys: [key], times: 1 }, digits: 4, mix: metal ? 'Gold' : debt ? 'Debt' : fundKind === 'Overseas' ? 'Overseas' : ['Equity', 'Index', 'ETF'].includes(group) ? 'Equity funds' : 'Mixed funds', tax: likeShares ? 'equity' : debt ? 'debt' : group === 'ETF' ? 'listed' : 'other' });
    } else if (kind === 'GOLD') Object.assign(out, { symbol: `Gold ${code}K`, name: `Gold ${code}K, by the gram`, asset: 'gold', unit: 'g', feed: { keys: ['METAL|XAU'], times: KARATS[code] ?? 1 }, mix: 'Gold' });
    else if (kind === 'SILVER') Object.assign(out, { symbol: 'Silver', name: 'Silver, by the gram', asset: 'gold', unit: 'g', feed: { keys: ['METAL|XAG'], times: 1 / 1000 }, mix: 'Gold' });
    else if (kind === 'CASH') Object.assign(out, { symbol: `Cash, ${code}`, name: CURRENCIES[code] ?? code, asset: 'cash', feed: code === 'INR' ? { keys: [], times: 1 } : { keys: [`FX|${code}/INR`], times: 1 }, mix: 'Cash', tax: 'none' });
    else if (kind === 'COIN') Object.assign(out, { asset: 'coin', feed: { keys: [key, DOLLAR], times: 1 }, mix: 'Coins', tax: 'coin', digits: 6 });
    return { ...out, ...(own?.mix ? { mix: own.mix } : {}), ...(own?.tax ? { tax: own.tax } : {}), typed: own?.price > 0 ? { price: own.price, day: own.day } : null };
  }
  const aboutOf = (key, name) => { const kept = about.get(key); if (kept) return kept; const fresh = describe(key, name); if (symbols.get(key)) about.set(key, fresh); return fresh; };
  /** Finds the share or fund that a file or a form means. Null when nothing fits. */
  function find({ key, isin, code, symbol, exchange } = {}) {
    // A closed fund is on no list, but its number still finds its old NAVs.
    if (key && /^(?:NSE_EQ|BSE_EQ|FUND|GOLD|SILVER|CASH|COIN)\|/.test(key) && (symbols.get(key) || /^(?:FUND\|\d{3,8}|GOLD\|(?:24|22|18)|SILVER\|999)$/.test(key) || CURRENCIES[key.replace('CASH|', '')])) return key;
    if (isin) { const share = symbols.byIsin(isin); if (share) return share.key; const fund = store.get('SELECT code FROM schemes WHERE isin=?1 OR isin2=?1', isin); if (fund) return 'FUND|' + fund.code; }
    const number = [code, exchange === 'FUND' ? symbol : null].find(text => /^\d{3,8}$/.test(text ?? ''));
    if (number && (exchange === 'FUND' || (!exchange && symbols.get('FUND|' + number)))) return 'FUND|' + number;
    const text = String(symbol ?? '').trim(), plain = text.toUpperCase().replace(/-(?:EQ|BE|BZ|SM|ST|GB|RR|IV|GS|TB|SG)$/, '').replace(/\.(?:NS|BO)$/, '');
    if (/^BSE/.test(exchange ?? '')) { const share = symbols.onBse(code || plain) ?? symbols.onBse(plain); if (share) return symbols.byIsin(share.isin)?.key ?? share.key; }
    const share = symbols.bySymbol(plain) ?? symbols.onBse(plain); if (share) return share.key;
    if (text.length > 8) { const same = value => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), fund = fundBook.search(text, 12).find(item => same(item.name) === same(text)); if (fund) return fund.key; }
    return null;
  }

  // ---- the book ----
  /** In order: the day, then the place within it. A split counts before the trades of its day, a sale after the purchases. */
  function rows() {
    if (held?.version !== version) held = { version, rows: store.all('SELECT * FROM trades ORDER BY day,seq,id').map(row => ({ ...row, key: keyNow(row) })) };
    return held.rows;
  }
  const rowsOf = account => (account ? rows().filter(row => row.account === account) : rows());
  const book = account => remember('book|' + (account ?? ''), 864e5, () => replay(rowsOf(account)));
  function changed() {
    version += 1; about.clear();
    const keys = [...new Set(book().holdings.filter(item => item.qty > 0).map(item => item.key))];
    live.keep('portfolio', keys.flatMap(key => aboutOf(key).feed?.keys ?? []));
    fundBook.fetchMissing(keys.filter(key => key.startsWith('FUND|')).map(key => Number(key.slice(5))).filter(code => !fundBook.statsOf(code)));
    live.tell('trades', {});
    findEvents();
  }
  let looking = false;
  /** Dividends, bonuses and splits of shares that are new here. The daily job keeps them up to date afterwards. */
  async function findEvents() {
    if (looking) return;
    const fresh = [...new Set(rows().map(row => row.key))].map(symbols.get).filter(share => share?.segment === 'NSE_EQ' && share.isin && !companies.partsOf(share.isin).actionsAt); if (!fresh.length) return;
    looking = true;
    const problems = await Promise.all(fresh.map(share => companies.load(share, { parts: [], background: true }).catch(error => error)));
    looking = false; version += 1; live.tell('trades', {});
    if (problems.some(Boolean)) log('Dividends and bonuses: ' + problems.find(Boolean).message);
  }
  /** Checks one row and gives it back the way it is kept. */
  function check(row) {
    const kind = Object.hasOwn(KINDS, row.kind) ? row.kind : refuse('Choose what happened'), day = Number.isInteger(row.day) ? row.day : dayNumber(String(row.day ?? ''));
    const account = cleanText(row.account, 40) || 'Main', today = dayNumber(clock.today());
    if (!(day >= 19_900_101) || dayNumber(new Date(Date.parse(dayText(day) + 'T00:00:00Z') || 0).toISOString().slice(0, 10)) !== day) refuse('Choose the date');
    if (day > today) refuse('That date is still to come');
    const number = value => (value === null || value === undefined || value === '' ? null : Number(value));
    const qty = MONEY.has(kind) ? 1 : number(row.qty) ?? (kind === 'dividend' ? 1 : null), price = FIRST_KIND.has(kind) ? null : number(row.price), charges = FIRST_KIND.has(kind) || MONEY.has(kind) ? 0 : number(row.charges);
    if (!(qty > 0 && qty < 1e12)) refuse(FIRST_KIND.has(kind) ? 'Enter how many new units each old one gives' : 'Enter the quantity');
    if (kind === 'split' && qty === 1) refuse('A split of 1 for 1 changes nothing');
    if (price !== null && !(price >= 0 && price < 1e12)) refuse('Enter the price');
    if (!FIRST_KIND.has(kind) && (price === null || (price === 0 && !['buy', 'sell'].includes(kind)))) refuse(MONEY.has(kind) || kind === 'dividend' ? 'Enter the amount' : 'Enter the price');
    if (charges !== null && !(charges >= 0 && charges < 1e12)) refuse('Charges can\'t be below zero');
    const typed = String(row.key ?? ''), key = MONEY.has(kind) ? CASH : typed.startsWith('OWN|') ? 'OWN|' + cleanText(typed.slice(4), 60) : find({ key: typed }) ?? refuse('Choose what you bought or sold');
    if (key === 'OWN|') refuse('Give it a name');
    if (key === CASH && !MONEY.has(kind)) refuse('For rupees use "Money in" and "Money out"');
    const what = describe(key, cleanText(row.name, 80));
    return { account, day, kind, asset: what.asset, key, name: what.symbol, qty, price, charges, note: cleanText(row.note, 280), seq: Number.isInteger(row.seq) ? row.seq : FIRST_KIND.has(kind) ? -1 : kind === 'sell' || kind === 'withdraw' ? 1 : 0 };
  }
  const insert = (row, batch = null) => Number(store.run('INSERT INTO trades (account,day,kind,asset,key,name,qty,price,charges,note,batch,seq) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', row.account, row.day, row.kind, row.asset, row.key, row.name, row.qty, row.price, row.charges, row.note, batch, row.seq).lastInsertRowid);
  /** Makes a change, and takes it back when it leaves a sale without enough units that was fine before. */
  function change(work) {
    const before = new Set(book().problems.map(item => item.id)); let result;
    try { store.together(() => { result = work(); version += 1; const fresh = replay(rows()).problems.find(item => !before.has(item.id)); if (fresh) refuse(fresh.text); }); }
    catch (error) { version += 1; throw error; }
    changed();
    return result;
  }
  const oneRow = id => store.get('SELECT * FROM trades WHERE id=?', Number(id)) ?? refuse('That row no longer exists');
  function save(row) {
    const clean = check(row);
    return change(() => {
      if (!row.id) return { id: insert(clean) };
      const old = oneRow(row.id), moved = old.day !== clean.day || old.kind !== clean.kind;
      store.run('UPDATE trades SET account=?,day=?,kind=?,asset=?,key=?,name=?,qty=?,price=?,charges=?,note=?,seq=? WHERE id=?', clean.account, clean.day, clean.kind, clean.asset, clean.key, clean.name, clean.qty, clean.price, clean.charges, clean.note, moved ? clean.seq : old.seq, old.id);
      return { id: old.id };
    });
  }
  const remove = ids => change(() => { let gone = 0; for (const id of ids) gone += store.run('DELETE FROM trades WHERE id=?', Number(id)).changes; return { gone }; });
  /** For a name no source knew: from now on it means this share or fund. */
  const rename = (from, to) => { const key = find({ key: to }) ?? refuse('Choose a share or a fund'), what = describe(key); return change(() => ({ rows: store.run('UPDATE trades SET key=?,asset=?,name=? WHERE key=?', key, what.asset, what.symbol, from).changes })); };

  // ---- today's worth ----
  function priceNow(what) {
    if (what.feed) {
      const quotes = what.feed.keys.map(key => live.get(key) ?? lastClose(key));
      if (quotes.every(quote => quote?.ltp > 0)) {
        const of = name => quotes.reduce((all, quote) => all * quote[name], what.feed.times), t = Math.min(...quotes.map(quote => quote.t ?? 0));
        return { price: of('ltp'), prev: quotes.every(quote => quote.prev > 0) ? of('prev') : null, t: Number.isFinite(t) ? t : null };
      }
    }
    return what.typed ? { price: what.typed.price, prev: null, t: null, typedOn: what.typed.day } : { price: null, prev: null, t: null };
  }
  function lastClose(key) { const [before, last] = [null, null, ...store.days(key, 2)].slice(-2); return last ? { ltp: last.c, prev: before?.c ?? null, t: Date.parse(dayText(last.day) + 'T10:00:00Z') } : null; }
  const yearly = flows => { const result = flows.some(flow => flow.amount > 0) && flows.some(flow => flow.amount < 0) ? calcXirr(flows.map(flow => ({ date: dayText(flow.day), amount: flow.amount }))) : null; return result?.ok ? result.rate : null; };
  const daysFrom = day => (Date.parse(clock.today()) - Date.parse(dayText(day))) / 86_400_000;
  /** Money put in and taken out. An account that has cash of its own counts only what crossed its edge. */
  function flowsOfBook(result, without = new Set()) {
    const funded = new Set(result.accounts.filter(item => item.funded).map(item => item.name));
    return [...result.accounts.flatMap(item => (item.funded ? item.flows.filter(flow => flow.funding) : item.flows)), ...result.holdings.filter(item => !funded.has(item.account) && !without.has(item.key)).flatMap(item => item.flows)].sort((a, b) => a.day - b.day);
  }

  function holdings(account) {
    const result = book(account), today = dayNumber(clock.today());
    const list = together(result.holdings).filter(item => item.qty > 0 || item.broken).map(item => {
      const what = aboutOf(item.key, item.name), now = priceNow(what), value = now.price === null || item.broken ? null : item.qty * now.price;
      const xirr = value === null || daysFrom(item.first) < 90 ? null : remember(`xirr|${account ?? ''}|${item.key}|${now.price.toPrecision(4)}`, 6e5, () => yearly([...item.flows, { day: today, amount: value }]));
      return { ...what, accounts: item.accounts, qty: item.qty, paid: item.cost, average: item.qty ? item.cost / item.qty : null, price: now.price, prev: now.prev, t: now.t, typedOn: now.typedOn ?? null, value, gain: value === null ? null : value - item.cost, realized: item.realized, dividends: item.dividends, first: item.first, lots: item.lots.length, noCharges: item.noCharges, broken: item.broken, xirr };
    });
    const funded = result.accounts.filter(item => item.funded), cash = sum(funded, item => item.cash);
    if (funded.length && Math.abs(cash) > 0.005) list.push({ ...describe(CASH), accounts: funded.map(item => item.name), qty: cash, paid: null, average: null, price: 1, prev: 1, t: null, typedOn: null, value: cash, gain: null, realized: 0, dividends: 0, first: null, lots: 0, noCharges: false, broken: false, xirr: null });
    return list.sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  }
  const sum = (list, of) => list.reduce((total, item) => total + (of(item) ?? 0), 0);
  function overview(account) {
    const list = holdings(account), result = book(account), priced = list.filter(item => item.value !== null), value = sum(priced, item => item.value), today = dayNumber(clock.today()), targets = store.doc('plan', 'targets')?.shares ?? {};
    const costed = priced.filter(item => item.paid !== null), unpriced = new Set(list.filter(item => item.value === null).map(item => item.key)), flows = flowsOfBook(result, unpriced);
    // What has no price is left out on both sides, unless its money can't be told apart from an account's own cash.
    const all = !result.holdings.some(item => unpriced.has(item.key) && result.accounts.some(each => each.funded && each.name === item.account));
    const mix = [...new Set([...MIXES.filter(name => priced.some(item => item.mix === name) || targets[name] > 0), ...priced.map(item => item.mix), ...Object.keys(targets).filter(name => targets[name] > 0)])].map(name => { const own = sum(priced.filter(item => item.mix === name), item => item.value); return { name, value: own, share: value ? own / value * 100 : 0, target: targets[name] ?? null }; });
    return {
      account: account ?? null, accounts: [...new Set(rows().map(row => row.account))].sort(), count: rows().length, holdings: list, mix,
      totals: {
        value, priced: priced.length, all: list.length, paid: sum(costed, item => item.paid), gain: sum(costed, item => item.gain), realized: sum(result.accounts, item => item.realized), dividends: sum(result.accounts, item => item.dividends), charges: sum(result.accounts, item => item.charges),
        today: sum(priced, item => (item.prev > 0 ? item.qty * (item.price - item.prev) : 0)), xirr: all && flows.length && daysFrom(flows[0].day) >= 90 ? remember(`xirr|${account ?? ''}||${value.toPrecision(5)}`, 6e5, () => yearly([...flows, { day: today, amount: value }])) : null, first: flows[0]?.day ?? null,
      },
      problems: result.problems, todo: todo(account, list, mix, value), indices: INDICES.map(name => symbols.indexByName(name)).filter(Boolean).map(row => ({ key: row.key, name: row.symbol || row.name })).concat({ key: 'METAL|XAU', name: 'Gold' }),
    };
  }
  /** Things worth doing something about, the most pressing first. */
  function todo(account, list, mix, value) {
    const out = [], today = dayNumber(clock.today()), missing = list.filter(item => item.value === null && !item.broken), broken = list.filter(item => item.broken), found = suggested(account).length;
    if (broken.length) out.push({ go: 'trades', bad: true, text: `${broken.map(item => item.symbol).slice(0, 3).join(', ')}: more sold than bought. A purchase, bonus or split is missing` });
    for (const item of book(account).accounts) if (item.funded && item.cash < -1) out.push({ go: 'trades', bad: true, text: `${item.name}: cash is below zero. A "Money in" row is missing` });
    if (found) out.push({ go: 'trades', text: `${found} ${found === 1 ? 'dividend, bonus or split' : 'dividends, bonuses or splits'} not in your trades yet` });
    if (missing.length) out.push({ go: 'holdings', text: `No price for ${missing.map(item => item.symbol).slice(0, 3).join(', ')}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''}. Pick what it is, or type a price` });
    for (const item of mix) if (item.target !== null && value && Math.abs(item.share - item.target) >= 5) out.push({ go: 'plan', text: `${item.name} ${Math.abs(item.share - item.target).toFixed(0)} points ${item.share > item.target ? 'over' : 'under'} target` });
    const taxed = tax(account), soon = taxed.open.filter(lot => lot.days !== null && lot.days > 0 && lot.days <= 60 && lot.gain > 0);
    if (soon.length) out.push({ go: 'tax', text: `${soon.length} ${soon.length === 1 ? 'purchase turns' : 'purchases turn'} long-term by ${formatDay(dayText(Math.max(...soon.map(lot => lot.turns))))}` });
    const year = taxed.years.find(item => item.year === taxYear(today)); if (year) out.push({ go: 'tax', text: 'Taxable gain so far this tax year', amount: year.short + year.long });
    return out;
  }

  // ---- the past ----
  /** Prices of one holding in rupees, one a day, oldest first. */
  async function pastOf(key) {
    const what = aboutOf(key); if (!what.feed?.keys.length) return [];
    if (key.startsWith('FUND|')) await funds.history(Number(key.slice(5)));
    const [first, second] = await Promise.all(what.feed.keys.map(each => history.days(each)));
    if (!second) return what.feed.times === 1 ? first : first.map(row => ({ day: row.day, c: row.c * what.feed.times }));
    const rate = reader(second); return first.map(row => ({ day: row.day, c: row.c * (rate.on(row.day) ?? NaN) * what.feed.times })).filter(row => row.c > 0);
  }
  /** `on(day)` is the last price on or before a day. Asking for later and later days is fast. */
  function reader(list) {
    let at = -1, last = 0;
    return { on(day) { if (day < last) at = -1; last = day; while (at + 1 < list.length && list[at + 1].day <= day) at += 1; return at < 0 ? null : list[at].c; } };
  }
  async function returns(account, indexKey = NIFTY) {
    return remember(`returns|${account ?? ''}|${indexKey}`, 5 * 60_000, async () => {
      const mine = rowsOf(account); if (!mine.length) return { years: [], line: [], holdings: [], missing: [] };
      const keys = [...new Set(mine.filter(row => !MONEY.has(row.kind)).map(row => row.key))], pasts = new Map(), missing = [];
      const get = async key => { try { pasts.set(key, await pastOf(key)); } catch (error) { log(`Past prices of ${key}: ${error.message}`); pasts.set(key, []); } if (!pasts.get(key).length && aboutOf(key).asset !== 'other') missing.push(aboutOf(key).symbol); };
      const index = history.days(indexKey).catch(() => []), nifty = indexKey === NIFTY ? index : history.days(NIFTY).catch(() => []);
      await Promise.all(keys.map(get));
      const base = await nifty, other = await index, first = mine[0].day;
      let days = base.filter(row => row.day >= first).map(row => row.day);
      if (!days.length || days[0] > first) days = [...new Set([...[...pasts.values()].flat().filter(row => row.day >= first).map(row => row.day), ...days])].sort((a, b) => a - b);
      const today = dayNumber(clock.today()); if (!days.length || (days.at(-1) < today && mine.at(-1).day > days.at(-1))) days.push(today);
      const priceOf = key => { const typed = aboutOf(key).typed, list = pasts.get(key) ?? []; return reader(list.length || !typed ? list : [{ day: typed.day, c: typed.price }]); };
      const line = worth(mine, days, priceOf), follow = reader(other), level = days.map(day => follow.on(day)), start = other.filter(row => row.day < days[0]).at(-1)?.c ?? level.find(value => value > 0) ?? null;
      const steps = level.map((value, at) => { const before = at ? level[at - 1] : start; return value > 0 && before > 0 ? value / before - 1 : NaN; });
      const indexIn = (from, to) => { const a = indexAt(other, from), b = indexAt(other, to); return a > 0 && b > 0 ? b / a - 1 : null; };
      const years = worthByYear(line).map(row => ({ ...row, index: indexIn(row.start > 0 ? row.from : days[0], row.to) }));
      const yearAgo = line.slice(-248), worst = falls(yearAgo.map(row => ({ day: row.day, c: row.level })))[0] ?? null, result = book(account), flows = flowsOfBook(result), end = line.at(-1).value, now = other.at(-1)?.c ?? null;
      const same = flows.length ? sameMoney(flows, day => indexAt(other, day), now) : null, list = holdings(account), biggest = list.find(item => item.asset !== 'cash' && item.value > 0), total = sum(list, item => item.value);
      const accounts = account ? [] : result.accounts.map(item => { const own = rowsOf(item.name), its = worth(own, days, priceOf), money = flowsOfBook(book(item.name)); return { name: item.name, value: its.at(-1).value, first: own[0].day, xirr: daysFrom(own[0].day) >= 90 ? yearly([...money, { day: today, amount: its.at(-1).value }]) : null, years: Object.fromEntries(worthByYear(its).map(row => [row.year, row.value])) }; });
      return {
        years, accounts, missing, first, index: indexKey, indexFirst: other[0]?.day ?? null,
        whole: { value: end, xirr: daysFrom(first) >= 90 ? yearly([...flows, { day: today, amount: end }]) : null, same, sameXirr: same !== null && daysFrom(first) >= 90 ? yearly([...flows, { day: today, amount: same }]) : null },
        risk: { fall: worst, moves: moveWith(line.map(row => (row.value > 1 ? row.step : NaN)), steps), biggest: biggest && total ? { symbol: biggest.symbol, share: biggest.value / total * 100 } : null, span: yearAgo.length },
        line: thin(line.map((row, at) => ({ day: row.day, value: Math.round(row.value), level: row.level * 100, index: level[at] > 0 && start ? level[at] / start * 100 : null }))),
        holdings: list.filter(item => item.feed?.keys.length).map(item => { const own = mine.filter(row => row.key === item.key), its = worth(own.filter(row => !MONEY.has(row.kind)), days, priceOf), flows_ = own.length ? together(result.holdings.filter(each => each.key === item.key))[0].flows : [], alike = sameMoney([...flows_].sort((a, b) => a.day - b.day), day => indexAt(other, day), now); return { key: item.key, symbol: item.symbol, value: item.value, gain: item.gain, realized: item.realized, dividends: item.dividends, first: item.first, xirr: item.xirr, indexXirr: alike === null || item.xirr === null ? null : yearly([...flows_, { day: today, amount: alike }]), years: Object.fromEntries(worthByYear(its).map(row => [row.year, row.value])) }; }),
      };
    });
  }
  function indexAt(list, day) { let low = 0, high = list.length - 1, found = null; while (low <= high) { const middle = (low + high) >> 1; if (list[middle].day <= day) { found = list[middle].c; low = middle + 1; } else high = middle - 1; } return found; }
  /** A chart needs no more points than a wide screen has dots. */
  const thin = list => { const step = Math.ceil(list.length / 1_600); return step < 2 ? list : list.filter((_, at) => at % step === 0 || at === list.length - 1); };

  // ---- tax ----
  const rulesNow = () => ({ ...TAX_RULES, ...Object.fromEntries(Object.entries(store.doc('plan', 'tax')?.rules ?? {}).filter(([name, value]) => Object.hasOwn(TAX_RULES, name) && Number.isFinite(value) && value >= 0)) });
  const taxKind = item => aboutOf(item.key, item.name).tax;
  function tax(account) {
    const rules = rulesNow(), result = book(account), today = dayNumber(clock.today()), sold = lotsSold(result.sales, taxKind, rules);
    const open = result.holdings.filter(item => item.qty > 0 && !item.broken).flatMap(item => {
      const what = aboutOf(item.key, item.name), { price } = priceNow(what); if (what.tax === 'none') return [];
      return item.lots.map(lot => { const how = lotTax(what.tax, lot.day, today, rules), value = price === null ? null : lot.qty * price; return { key: item.key, symbol: what.symbol, account: item.account, lot: lot.id, bought: lot.day, qty: lot.qty, cost: lot.cost, value, gain: value === null ? null : value - lot.cost, kind: what.tax, long: how.long, rate: how.rate, turns: how.turns, days: how.long || !how.turns ? null : (Date.parse(dayText(how.turns)) - Date.parse(clock.today())) / 86_400_000 }; });
    });
    const years = taxYears(sold, rules), now = taxYear(today); if (!years.some(item => item.year === now)) years.push({ year: now, name: taxYearName(now), short: 0, long: 0, freeUsed: 0, freeLeft: rules.free, usedOld: 0, taxed: 0, tax: 0, sales: 0, left: years.at(-1)?.left ?? { short: 0, long: 0 } });
    const dividends = new Map(); for (const item of result.dividends) dividends.set(taxYear(item.day), (dividends.get(taxYear(item.day)) ?? 0) + item.amount);
    return { rules, usual: TAX_RULES, kinds: TAX_KINDS, years: years.map(item => ({ ...item, dividends: dividends.get(item.year) ?? 0 })).reverse(), sold: sold.map(({ tax: how, ...lot }) => ({ ...lot, symbol: aboutOf(lot.key, lot.name).symbol, long: how.long, rate: how.rate, year: taxYear(lot.sold) })).reverse(), open, now };
  }
  /** What a sale would cost in tax if it were made today. Nothing is kept. */
  function trySale({ account, key, qty, price }) {
    const item = book(account || undefined).holdings.filter(each => each.key === key && (!account || each.account === account)).sort((a, b) => b.qty - a.qty)[0]; if (!item) refuse('You don\'t hold that');
    const units = Number(qty), each = Number(price) || priceNow(aboutOf(key)).price; if (!(units > 0)) refuse('Enter how much you would sell'); if (!(each > 0)) refuse('Enter a price');
    const taken = relieve(item.lots, units) ?? refuse(`You hold ${Number(item.qty.toFixed(4))} in ${item.account}`), today = dayNumber(clock.today()), rules = rulesNow(), net = units * each, cost = sum(taken.parts, part => part.cost);
    const sale = { key, name: item.name, account: item.account, day: today, parts: taken.parts.map(part => ({ bought: part.day, qty: part.qty, cost: part.cost, net: net * part.qty / units })) };
    const before = lotsSold(book().sales, taxKind, rules), parts = lotsSold([sale], taxKind, rules), year = taxYear(today), taxIn = lots => taxYears(lots, rules).find(row => row.year === year)?.tax ?? 0;
    const waits = parts.filter(part => !part.tax.long && part.tax.turns && part.gain > 0), later = waits.length ? Math.max(...waits.map(part => part.tax.turns)) : null;
    return {
      account: item.account, qty: units, price: each, net, cost, gain: net - cost, tax: taxIn([...before, ...parts]) - taxIn(before), later, laterTax: later ? taxIn([...before, ...parts.map(part => ({ ...part, tax: part.tax.long || !part.tax.turns ? part.tax : lotTax(part.kind, part.bought, part.tax.turns, rules) }))]) - taxIn(before) : null,
      parts: parts.map(part => ({ bought: part.bought, qty: part.qty, cost: part.cost, gain: part.gain, long: part.tax.long, rate: part.tax.rate, turns: part.tax.long ? null : part.tax.turns })),
    };
  }

  // ---- dividends, splits and bonuses that NSE lists and the book does not ----
  const dismissed = () => new Set(store.doc('plan', 'dismissed')?.ids ?? []);
  function suggested(account) {
    return remember('suggested|' + (account ?? ''), 60_000, () => {
      const mine = rowsOf(account), gone = dismissed(), today = dayNumber(clock.today()), out = [], groups = new Map();
      for (const row of mine) if (/_EQ\|/.test(row.key)) { const id = row.account + '\n' + row.key; if (!groups.has(id)) groups.set(id, []); groups.get(id).push(row); }
      const apart = (a, b) => (Date.parse(dayText(b)) - Date.parse(dayText(a))) / 86_400_000;
      for (const own of groups.values()) {
        const what = aboutOf(own[0].key, own[0].name), kept = [...own];
        for (const action of what.isin ? [...companies.actionsOf(what.isin)].sort((a, b) => a.day - b.day) : []) {
          const kind = { DIVIDEND: 'dividend', SPLIT: 'split', BONUS: 'bonus' }[action.type]; if (!kind || action.day <= own[0].day || action.day > today || (kind === 'dividend' ? !action.amount : !(action.factor > 0 && action.factor < 1))) continue;
          if (own.some(row => row.kind === kind && (kind === 'dividend' ? apart(action.day, row.day) >= -3 && apart(action.day, row.day) <= 60 : Math.abs(apart(action.day, row.day)) <= 20))) continue;
          const id = [own[0].account, own[0].key, action.day, kind].join('|'), units = replay(kept.filter(row => row.day < action.day)).holdings[0]?.qty ?? 0; if (!(units > 0)) continue;
          const row = { id, account: own[0].account, key: own[0].key, name: own[0].name, symbol: what.symbol, day: action.day, kind, qty: kind === 'dividend' ? units : kind === 'split' ? Number((1 / action.factor).toFixed(6)) : Number((1 / action.factor - 1).toFixed(6)), price: kind === 'dividend' ? action.amount : null, charges: 0, note: action.text, seq: -1 };
          if (kind !== 'dividend') { kept.push(row); kept.sort((a, b) => a.day - b.day || (a.seq ?? 0) - (b.seq ?? 0)); }
          if (!gone.has(id)) out.push({ ...row, held: units });
        }
      }
      return out.sort((a, b) => b.day - a.day);
    });
  }
  function takeSuggested(ids) {
    const wanted = new Set(ids), rows_ = suggested().filter(row => wanted.has(row.id)); if (!rows_.length) refuse('Those are no longer missing');
    return keepBatch('Dividends, bonuses and splits from NSE', rows_.map(row => check({ ...row, seq: row.kind === 'dividend' ? 0 : -1 })));
  }
  const dismiss = ids => { store.putDoc('plan', 'dismissed', { ids: [...dismissed(), ...ids.map(String)].slice(-2_000) }); version += 1; live.tell('trades', {}); return { ok: true }; };

  // ---- files ----
  const same = row => [row.account, row.day, row.kind, row.key, Number((row.qty ?? 0).toFixed(6)), Number((row.price ?? 0).toFixed(4))].join('|');
  /** Holds the file while you look at it. Nothing is kept until you say so. */
  function open(name, text, account) { upload = { id: String(clock.now()), name: cleanText(name, 120) || 'File', ...readFile(name, text) }; return preview({ id: upload.id, account }); }
  function planned(options) {
    if (upload?.id !== String(options.id)) refuse('Choose the file again');
    const counts = new Map(); for (const row of rows()) counts.set(same(row), (counts.get(same(row)) ?? 0) + 1);
    let raw;
    if (upload.what === 'csv') raw = csvRows(upload, { map: { ...upload.map, ...options.map }, order: options.order ?? upload.order, account: cleanText(options.account, 40) || 'Main', charges: options.charges });
    else if (upload.what === 'lists') raw = (upload.lists.goldAndCash ?? []).map((item, at) => { const today = dayNumber(clock.today()), key = item.kind === 'gold' ? 'GOLD|' + item.karat : 'CASH|' + item.currency, price = item.paid ? item.paid / item.quantity : priceNow(describe(key)).price; return key === CASH ? { row: at + 1, account: 'Bank', day: today, kind: 'deposit', said: null, qty: 1, price: item.quantity, charges: 0, note: 'From Market records' } : { row: at + 1, account: item.kind === 'gold' ? 'Gold' : 'Foreign cash', day: today, kind: 'buy', said: { key }, qty: item.quantity, price: price ?? 0, charges: 0, note: item.paid ? 'From Market records, which kept no date' : 'From Market records, which kept no date or cost' }; });
    else raw = upload.rows.map((row, at) => ({ row: at + 1, ...row, ...(upload.what === 'statement' ? { account: cleanText(options.account, 40) || 'Main' } : {}) }));
    const bad = raw.filter(row => row.why), good = raw.filter(row => !row.why).flatMap(row => {
      const key = row.said ? find(row.said) : CASH, words = cleanText(row.said?.symbol || row.said?.isin || row.said?.code, 60), unknown = !key;
      try { const clean = check({ ...row, key: key ?? 'OWN|' + ((row.said?.exchange ? row.said.exchange + ':' : '') + words), name: words }); return [{ row: row.row, unknown, said: words, ...clean }]; } catch (error) { bad.push({ row: row.row, why: error.message.toLowerCase() }); return []; }
    });
    const list = upload.what === 'csv' && options.join !== false ? joinFills(good) : good;
    for (const row of list) { const id = same(row), left = counts.get(id) ?? 0; row.held = left > 0; if (left) counts.set(id, left - 1); }
    return { list, bad };
  }
  function preview(options) {
    const { list, bad } = planned(options), fresh = list.filter(row => !row.held), after = replay([...rows(), ...fresh.map((row, at) => ({ ...row, id: 'new-' + at }))].sort((a, b) => a.day - b.day || a.seq - b.seq)), before = new Set(book().problems.map(item => item.id));
    return {
      id: upload.id, name: upload.name, what: upload.what, accounts: [...new Set(list.map(row => row.account))], rows: list.slice(0, 300), count: list.length, fresh: fresh.length, held: list.length - fresh.length, unknown: [...new Set(list.filter(row => row.unknown).map(row => row.said))], bad: bad.filter(row => !row.quiet).slice(0, 60), left: bad.filter(row => !row.quiet).length, short: after.problems.filter(item => !before.has(item.id)).map(item => item.text).slice(0, 20),
      ...(upload.what === 'csv' ? { headers: upload.headers, map: { ...upload.map, ...options.map }, order: options.order ?? upload.order, sample: upload.table[0] } : {}), ...(upload.what === 'lists' ? { lists: { stocks: upload.lists.stocks?.length ?? 0, funds: upload.lists.funds?.length ?? 0, notes: Object.keys(upload.lists.notes ?? {}).length, others: [...(upload.lists.pairs ?? []), ...(upload.lists.coins ?? [])].length, cashPlan: Boolean(upload.lists.cashPlan) } } : {}), prices: upload.prices?.length ?? 0, ...(upload.what === 'statement' ? { statement: upload.about } : {}),
    };
  }
  const batchName = () => 'i' + clock.now().toString(36);
  /** Keeps many rows as one step, so all of them can be taken back together. */
  function keepBatch(name, list, more = () => []) {
    const batch = batchName();
    store.together(() => { for (const row of list) insert(row, batch); store.putDoc('import', batch, { name, rows: list.length, t: clock.now(), made: more() }); });
    changed(); live.tell('doc', { kind: 'import', id: batch });
    return { batch, rows: list.length };
  }
  function take(options) {
    const { list } = planned(options), fresh = list.filter(row => !row.held || options.again), what = upload;
    const result = keepBatch(what.name, fresh, () => {
      const made = [], put = (kind, id, value) => { if (!store.doc(kind, id)) { store.putDoc(kind, id, value); made.push([kind, id]); } };
      if (what.what === 'lists') {
        const { stocks = [], funds: codes = [], notes = {}, pairs = [], coins = [] } = what.lists, keysOf = list_ => list_.map(find_ => find({ symbol: find_.split(':')[1], exchange: 'NSE' })).filter(Boolean);
        if (stocks.length) put('list', 'old-stocks', { name: 'Old stock list', keys: keysOf(stocks) });
        if (codes.length) put('list', 'old-funds', { name: 'My funds', keys: codes.map(code => 'FUND|' + code) });
        const others = [...pairs.map(pair => 'FX|' + pair), ...coins.map(code => 'COIN|' + code)].filter(key => symbols.get(key)); if (others.length) put('list', 'old-others', { name: 'Currency and coins', keys: others });
        for (const [key, note] of Object.entries(notes)) { const share = find({ symbol: key.replace(/^NSE:/, ''), exchange: 'NSE' }); if (share && note.text) put('note', 'case-' + docId(share), { text: note.text, buyBelow: '', review: '' }); }
      }
      // A typed price counts only while no source has one.
      for (const mark of what.prices ?? []) { const key = find(mark.said) ?? 'OWN|' + mark.said.exchange + ':' + mark.said.symbol; put('holding', docId(key), { key, price: mark.price, day: mark.day }); }
      return made;
    });
    upload = null; for (const [kind, id] of store.doc('import', result.batch).made) live.tell('doc', { kind, id });
    return result;
  }
  function undo(batch) {
    const found = store.doc('import', batch) ?? refuse('That import no longer exists');
    const result = change(() => { const gone = store.run('DELETE FROM trades WHERE batch=?', batch).changes; for (const [kind, id] of found.made ?? []) store.dropDoc(kind, id); store.dropDoc('import', batch); return { gone }; });
    for (const [kind, id] of [...(found.made ?? []), ['import', batch]]) live.tell('doc', { kind, id });
    return result;
  }

  return {
    overview, returns, tax, trySale, save, remove, rename, open, preview, take, undo, takeSuggested, dismiss, changed, describe, find,
    suggested,
    trades: account => rowsOf(account).map(({ seq: _, ...row }) => ({ ...row, symbol: MONEY.has(row.kind) ? '' : aboutOf(row.key, row.name).symbol })).reverse(),
    imports: () => store.docs('import').sort((a, b) => b.t - a.t),
    /** How a holding is grouped and taxed, and a price for what no source prices. */
    setHolding({ key, mix, tax: kind, price, day }) {
      const old = store.doc('holding', docId(key)) ?? {}, next = { ...old, key, ...(mix === undefined ? {} : { mix: cleanText(mix, 30) || undefined }), ...(kind === undefined ? {} : { tax: Object.hasOwn(TAX_KINDS, kind) ? kind : undefined }), ...(price === undefined ? {} : { price: Number(price) > 0 ? Number(price) : undefined, day: Number(price) > 0 ? day ?? dayNumber(clock.today()) : undefined }) };
      store.putDoc('holding', docId(key), next); changed(); return describe(key);
    },
    keys: () => [...new Set(book().holdings.filter(item => item.qty > 0).map(item => item.key))],
  };
}
