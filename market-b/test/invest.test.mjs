import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../server/api.mjs';
import { createApp } from '../server/app.mjs';
import { createTokenBox } from '../server/auth.mjs';
import { dividendsOf, figuresOf, periodOf, readAction, SHAPES, valuedAt } from '../server/calc/company.mjs';
import { kindOf, planOf, plainName } from '../server/calc/fundKinds.mjs';
import { compareLines, falls, growth, lineStats, monthsBefore, rolling } from '../server/calc/line.mjs';
import { addDays, dayNumber } from '../server/clock.mjs';
import { tempFolder } from './helpers.mjs';
import { madeUpMarket, START } from './madeUpMarket.mjs';

const TOKEN = 'made-up-token-for-tests-0123456789', INFY = 'NSE_EQ|INE009A01021', RELIANCE = 'NSE_EQ|INE002A01018';
/** A line with one price a day, from a rule. */
const line = (from, count, price) => Array.from({ length: count }, (_, index) => ({ day: dayNumber(addDays(from, index)), c: price(index) }));
const near = (value, wanted, off = 1e-6) => assert.ok(Math.abs(value - wanted) <= off, `${value} is not ${wanted}`);

test('returns: yearly growth, the last day of a month, and nothing invented for a young fund', () => {
  assert.equal(monthsBefore(20260331, 1), 20260228); assert.equal(monthsBefore(20240331, 1), 20240229); assert.equal(monthsBefore(20260115, 13), 20241215);
  const rows = line('2020-01-01', 2_200, index => 100 * 1.1 ** (index / 365.25));
  near(growth(rows, 12), 0.1, 0.001); near(growth(rows, 36), 0.1, 0.001); assert.equal(growth(rows, 120), null);
  const three = rolling(rows, 36); assert.ok(three.length > 30); for (const point of three) near(point.value, 0.1, 0.001);
  const stats = lineStats(rows); near(stats.year3, 0.1, 0.001); near(stats.roll3, 0.1, 0.001); assert.equal(stats.fall, null); assert.ok(stats.swings < 0.001);
  const young = lineStats(rows.slice(0, 200)); assert.equal(young.year, null); assert.equal(young.roll3, null); assert.equal(young.whole, null);
  // A hole in the history is not a return.
  assert.equal(growth([...rows.slice(0, 100), ...rows.slice(500, 520)], 12), null);
  assert.equal(lineStats([]), null);
});
test('falls: the deepest first, with the day each was made good', () => {
  const found = falls([[1, 100], [2, 80], [3, 100], [4, 120], [5, 60], [6, 90]].map(([day, c]) => ({ day, c })), 5);
  assert.deepEqual(found, [{ from: 4, to: 5, fall: -0.5, back: null }, { from: 1, to: 2, fall: 80 / 100 - 1, back: 3 }]);
});
test('comparing lines starts all at 100 on the first day they share', () => {
  const a = line('2026-01-01', 200, index => 50 + index), b = line('2026-02-01', 150, index => 1000 + index * 20);
  const result = compareLines([a, b]);
  assert.equal(result.from, 20260201); assert.deepEqual(result.lines.map(item => item.points[0]), [100, 100]); near(result.lines[0].gain, (50 + 180) / (50 + 31) - 1, 0.02); assert.ok(result.alike[0][1] <= 1);
  assert.equal(compareLines([a, line('2030-01-01', 5, () => 1)]), null);
});
test('fund names and categories, old and new, land in the same place', () => {
  assert.deepEqual(kindOf('Equity Scheme - Flexi Cap Fund'), kindOf('Equity Schemes - Flexi Cap Fund')); assert.deepEqual(kindOf('Equity Scheme - Large & Mid Cap Fund'), ['Equity', 'Large and mid cap']);
  assert.deepEqual(kindOf('Other Scheme - Index Funds', 'X Nifty SDL Apr 2027 Index Fund'), ['Index', 'Debt']); assert.deepEqual(kindOf('Index Funds - Equity Funds', 'X Nifty 50 Index Fund'), ['Index', 'Shares']);
  assert.deepEqual(kindOf('Income/Debt Oriented Schemes - Ultra Short to Short Term Fund'), ['Debt', 'Low duration']); assert.deepEqual(kindOf('Income/Debt Oriented Schemes - Medium to Long Term Fund'), ['Debt', 'Medium to long']); assert.deepEqual(kindOf('Income'), ['Debt', 'Other debt']);
  assert.deepEqual(kindOf('Solution Oriented Schemes ** - Retirement Fund'), ['Goal', 'Retirement']); assert.deepEqual(kindOf('Other Scheme - Other  ETFs', 'X Gold ETF'), ['ETF', 'Gold']); assert.deepEqual(kindOf('Overseas Fund of Funds - Fund of Funds investing overseas'), ['Fund of funds', 'Overseas']);
  assert.deepEqual(planOf('A Dividend Yield Fund - Direct Plan - Growth'), { plan: 'direct', option: 'growth' }); assert.deepEqual(planOf('A Fund - Regular Plan - Payout of Income Distribution cum capital withdrawal option'), { plan: 'regular', option: 'payout' }); assert.equal(planOf('A Fund - Unclaimed IDCW More than 3 years'), null);
  assert.equal(plainName('Parag Parikh Flexi Cap Fund - Direct Plan - Growth'), 'Parag Parikh Flexi Cap Fund'); assert.equal(plainName('SBI FLEXICAP FUND - Regular Plan - Growth'), 'SBI Flexicap Fund'); assert.equal(plainName('PGIM India Flexi Cap Fund - Regular Plan - Regular Growth'), 'PGIM India Flexi Cap Fund');
});
test('company figures: text becomes numbers, and an old P/E follows price and profit', () => {
  assert.equal(periodOf('Mar 2026'), 202603); assert.equal(periodOf('2026'), null);
  const income = SHAPES.income({ income_statement: [{ category: 'net_profit', history: [{ period: 'Mar 2026', value: '200' }, { period: 'Mar 2025', value: '100' }, { period: 'Mar 2024', value: '1,00.0' }] }, { category: 'revenue', history: [{ period: 'Mar 2026', value: '1100' }, { period: 'Mar 2025', value: 1000 }] }] });
  const prices = line('2024-06-01', 930, index => (index < 700 ? 50 : 100));
  const figures = figuresOf({ ratios: SHAPES.ratios([{ name: 'P/E', company_value: '20', sector_value: '30' }, { name: 'ROCE', company_value: '18.5%', sector_value: 'NA' }]), income, balance: SHAPES.balance({ history: [{ period: 'Mar 2026', total_asset: '1000', total_liability: 400 }] }) }, prices, prices.at(-1).day, prices.at(-1).day);
  assert.equal(figures.pe, 20); assert.equal(figures.roce, 18.5); assert.equal(figures.sectorRoce, null); near(figures.eps, 5); near(figures.salesGrowth, 10); near(figures.profitGrowth, 100); near(figures.liabilityRatio, 40);
  // Half the price and half the profit is the same P/E. Half the price with today's profit is half.
  const past = valuedAt(prices, 20, income.net_profit, 200); near(past[0].value, 20); near(past.at(-1).value, 20); assert.equal(past[0].day >= 20240601, true);
  assert.deepEqual(valuedAt(prices, null, income.net_profit, 200), []); assert.deepEqual(Object.values(figuresOf({}, [])).filter(value => value !== null), []);
});
test('events: NSE\'s own words give the amount, and a later bonus halves an earlier dividend', () => {
  const read = (purpose, actionType = 'DIVIDEND', adjustmentFactor = 1, exDate = '2026-06-10') => readAction({ purpose, actionType, adjustmentFactor, exDate });
  assert.equal(read('Interim Dividend - Rs 6.50 Per Share').amount, 6.5); assert.equal(read('Dividend-Rs.7.5/- Per Sh.').amount, 7.5); assert.equal(read('Dividend - Re 1 Per Share/Special Dividend - Rs 2 Per Share').amount, 3);
  assert.deepEqual([read('Int Div-Rs.11/- Per Sh', 'OTHER').type, read('Int Div-Rs.11/- Per Sh', 'OTHER').amount], ['DIVIDEND', 11]);
  assert.equal(read('Face Value Split (Sub-Division) - From Rs 5/- Per Share To Re 1/- Per Share', 'SPLIT', 0.2).amount, null); assert.equal(read('Bonus 1:1', 'BONUS', 0.5).factor, 0.5); assert.equal(read('x', 'DIVIDEND', 1, 'soon'), null);
  assert.equal(dividendsOf([read('Dividend - Rs 10 Per Share', 'DIVIDEND', 1, '2026-03-01'), read('Bonus 1:1', 'BONUS', 0.5, '2026-05-01'), read('Dividend - Rs 4 Per Share', 'DIVIDEND', 1, '2024-01-01')], 20261222), 5);
});

async function program(t, { token = TOKEN } = {}) {
  const places = tempFolder(t); let time = START;
  const now = () => time, market = madeUpMarket({ token: TOKEN, now }), tokens = createTokenBox({ folder: places.secrets, now });
  if (token) tokens.save(token);
  // The clock jumps over every wait inside a rate limit.
  const app = createApp({ paths: places, tokens, now, fetchImpl: market.fetchImpl, WebSocketImpl: class { constructor() { this.readyState = 0; } close() {} send() {} }, makeWorld: market.makeWorld, wait: (work, ms) => { time += ms; setImmediate(work); }, log: () => {} });
  t.after(() => app.stop());
  await app.symbols.refresh(); app.world.start(); await app.board.pull();
  const api = createApi(app), ask = (route, body, method = body === undefined ? 'GET' : 'POST') => { const url = new URL('http://x' + route); return api.answer(method, url.pathname, url.searchParams, body); };
  const until = async (check, what) => { for (let turn = 0; turn < 400; turn += 1) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 10)); } assert.fail('waited too long for ' + what); };
  return { app, ask, market, until, later: ms => { time += ms; }, calls: part => market.asked.filter(address => address.includes(part)).length };
}

test('a share\'s page: figures, accounts, owners, events, and nothing asked twice', async t => {
  const { ask, calls, app, later } = await program(t);
  const page = await ask('/company?key=' + encodeURIComponent(RELIANCE));
  assert.equal(page.problem, null); assert.ok(page.figures.pe > 0 && page.figures.eps > 0 && page.figures.promoters > 0 && page.figures.sector); assert.equal(Object.keys(page.income.net_profit).length, 4); assert.equal(page.incomeKind, 'consolidated');
  assert.ok(page.valued.pe.length > 12 && page.figures.peLow <= page.figures.peMiddle && page.figures.peMiddle <= page.figures.peHigh); assert.ok(page.actions.length >= 2); assert.ok(page.peers.length >= 3);
  const before = calls('/fundamentals/'); await ask('/company?key=' + encodeURIComponent(RELIANCE)); assert.equal(calls('/fundamentals/'), before, 'fresh figures are not asked for again');
  later(8 * 86_400_000); await ask('/company?key=' + encodeURIComponent(RELIANCE)); assert.equal(calls('/fundamentals/'), before + 2, 'a week later only the ratios and quarters are');
  // The same figures reach tables and rules, and P/E follows the price.
  const [row] = (await ask('/about', { keys: [RELIANCE] })).rows; assert.equal(row.f.pe, page.figures.pe);
  assert.equal(app.scans.valueFor('PE > 0 and SECTOR = "' + page.figures.sector + '"', RELIANCE), true); const was = app.scans.valueFor('PE', RELIANCE);
  app.live.put(RELIANCE, { ltp: app.live.get(RELIANCE).ltp * 2, t: START + 9 * 86_400_000 }, 'stream'); near(app.scans.valueFor('PE', RELIANCE) / was, 2, 1e-6);
  await assert.rejects(ask('/company?key=' + encodeURIComponent('NSE_INDEX|Nifty 50')), /shares only/);
});
test('without a token a share\'s page still has prices and events', async t => {
  const { ask, calls } = await program(t, { token: null }), page = await ask('/company?key=' + encodeURIComponent(INFY));
  assert.equal(page.hasToken, false); assert.equal(page.figures.pe, null); assert.ok(page.actions.length >= 2); assert.equal(calls('/fundamentals/'), 0);
});
test('screens: figures arrive in the background, and a screen finds the right shares', async t => {
  const { app, ask, until } = await program(t), keys = app.symbols.shares().slice(0, 30).map(row => row.key);
  await app.companies.fillInBackground(() => keys); await app.history.warm(keys); assert.equal(app.companies.backlog().held, 30);
  const result = await ask('/scan', { rule: 'ROCE > 18 and LIABILITY_RATIO < 60', columns: ['ROCE', 'LIABILITY_RATIO', 'SECTOR'], sort: 'ROCE' });
  assert.ok(result.found > 0 && result.found < 30); assert.ok(result.rows.every(row => row.values[0] > 18 && row.values[1] < 60 && row.values[2])); assert.deepEqual([...result.rows].sort((a, b) => b.values[0] - a.values[0]), result.rows);
  const { scans } = await ask('/scans'); assert.equal(scans.filter(scan => scan.screen).length, 6);
  assert.equal((await ask('/docs/scan/mine', { name: 'Mine', rule: 'ROCE > 10', screen: true }, 'PUT')).screen, true);
  await until(() => true, 'nothing');
});
test('funds: categories, returns once the past has arrived, rank, page and search', async t => {
  const { app, ask, until } = await program(t);
  await app.jobs.runNow('nav');
  const { kinds } = await ask('/fund-kinds'); assert.deepEqual(kinds.map(row => row.group), ['Equity', 'Index', 'Hybrid', 'Debt', 'ETF']);
  const open = () => ask('/funds?group=Equity&kind=Flexi%20cap&plan=direct&option=growth&by=year3');
  const first = await open(); assert.equal(first.rows.length, 24, 'old and new category names count together'); assert.equal(first.missing, 24); assert.ok(first.rows.every(row => row.nav > 0));
  await until(async () => (await open()).missing === 0, 'the histories');
  const full = await open(), ranked = full.rows.filter(row => row.rank); assert.equal(full.ranked, ranked.length); assert.ok(ranked.length < 24, 'a fund younger than three years has no rank'); assert.equal(ranked.find(row => row.rank === 1).year3, Math.max(...ranked.map(row => row.year3)));
  const page = await ask('/fund?code=' + ranked[0].code); assert.equal(page.rank, ranked[0].rank); assert.equal(page.others.length, 3); assert.equal(page.falls.length, 5); assert.ok(page.rolling[3].length > 12); assert.equal(page.about.kind, 'Flexi cap');
  const found = await ask('/search?q=house%20aa%20flexi'); assert.equal(found[0].kind, 'Fund'); assert.match(found[0].name, /direct, growth/);
  // A fund works like any symbol in a list.
  const key = 'FUND|' + ranked[0].code, [row] = (await ask('/about', { keys: [key] })).rows; assert.equal(row.i.symbol, ranked[0].name); assert.equal(row.s.year3, ranked[0].year3); assert.ok(app.scans.valueFor('YEAR3', key) !== null); assert.ok((await ask('/bars?key=' + encodeURIComponent(key))).rows.length > 1_000);
  await assert.rejects(ask('/fund?code=abc'), /Choose a fund/);
});
test('comparison, index value, currency and events', async t => {
  const { app, ask } = await program(t);
  await app.jobs.runNow('nav'); await app.jobs.runNow('index-past');
  const result = await ask('/compare', { keys: [RELIANCE, 'FX|USD/INR', 'FUND|120716'], from: 20250101 }); assert.equal(result.lines.length, 3); assert.ok(result.lines.every(item => item.points[0] === 100 && item.points.length === result.days.length)); assert.equal(result.failed.length, 0);
  const { rows } = await ask('/index-value'), nifty = rows.find(row => row.name === 'Nifty 50'); assert.ok(nifty.cheaper >= 0 && nifty.cheaper <= 100 && nifty.days >= 200); assert.equal((await ask('/index-value/Nifty%2050')).length, nifty.days);
  const rates = (await ask('/bars?key=' + encodeURIComponent('FX|EUR/USD'))).rows; assert.equal(rates[0].day, 19990104); near(rates[0].c, 1 / 0.9, 0.03);
  assert.ok((await ask('/board')).mcx.length === 3);
  await app.companies.load(app.symbols.get(RELIANCE)); const events = await ask('/events'); assert.ok(events.rows.some(row => row.symbol === 'RELIANCE' && row.amount > 0)); assert.ok(events.waiting > 0);
});
test('alerts on headlines and on an IPO\'s last day fire once', async t => {
  const { app, ask, later } = await program(t);
  await ask('/alerts/n1', { scope: 'news', target: 'consumer prices', official: true, repeat: 'every' }, 'PUT'); await ask('/alerts/i1', { scope: 'ipo', target: 'all', repeat: 'every' }, 'PUT');
  await assert.rejects(ask('/alerts/n2', { scope: 'news', target: 'a', repeat: 'every' }, 'PUT'), /three letters/);
  const add = (id, title, topics) => app.store.run('INSERT INTO news VALUES (?,?,?,?,?,?,?)', id, START, title, 'https://news.example/' + id, 'Statistics', topics, '');
  add('n-1', 'Consumer prices, December', 'markets'); add('n-2', 'Consumer prices, December', 'Official'); await app.jobs.runNow('share-news');
  await app.jobs.runNow('ipos'); later(60_000); await app.jobs.runNow('ipos'); await app.jobs.runNow('share-news');
  assert.deepEqual((await ask('/alerts')).log.map(row => row.rule).sort(), ['i1', 'n1']); assert.match((await ask('/alerts')).log.find(row => row.rule === 'i1').detail, /Sample Issue B closes today/);
});
