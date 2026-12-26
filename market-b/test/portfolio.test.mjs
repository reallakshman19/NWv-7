import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { buildDemoSamplePortfolioPayload } from '../../src/market/features/portfolio/demoSamplePortfolio.js';
import { replayPortfolio } from '../../src/market/features/portfolio/portfolioAccounting.js';
import { replayAccountEvents } from '../../src/market/features/portfolio/portfolioEvents.js';
import { calcXirr } from '../../src/market/math/xirrSolver.js';
import { csvRows, joinFills, readDay, readFile, readKind } from '../server/calc/importFile.mjs';
import { moveWith, relieve, replay, sameMoney, together, worth, worthByYear } from '../server/calc/ledger.mjs';
import { addMonths, lotsSold, lotTax, TAX_RULES, taxYear, taxYearName, taxYears } from '../server/calc/tax.mjs';
import { program } from './program.mjs';

const near = (value, wanted, off = 1e-6) => assert.ok(Math.abs(value - wanted) <= off, `${value} is not ${wanted}`);
const INFY = 'NSE_EQ|INE009A01021', RELIANCE = 'NSE_EQ|INE002A01018';
const row = (kind, day, qty, price, charges = 0, more = {}) => ({ id: `${kind}${day}`, account: 'Main', key: 'NSE_EQ|X', asset: 'share', name: 'X', kind, day, qty, price, charges, ...more });

test('the book: oldest units go first, with charges, splits and bonuses', () => {
  const { holdings: [item], sales, accounts: [account] } = replay([row('deposit', 20261216, 1, 10_000), row('buy', 20261216, 10, 100, 2), row('buy', 20261217, 10, 200, 3), row('sell', 20261218, 12, 300, 4)]);
  // The same hand-worked figures the old page is tested with.
  near(account.cash, 10_591); near(item.qty, 8); near(item.cost, 1_602.4); near(item.realized, 2_193.4); assert.deepEqual(item.lots.map(lot => lot.id), ['buy20261217']);
  assert.deepEqual(sales[0].parts.map(part => [part.bought, part.qty]), [[20261216, 10], [20261217, 2]]);
  const { holdings: [grown] } = replay([row('buy', 20250101, 10, 100), row('split', 20250601, 5), row('bonus', 20250701, 1), row('sell', 20250801, 60, 12)]);
  near(grown.qty, 40); near(grown.cost, 0); near(grown.realized, 60 * 12 - 1_000); assert.deepEqual(grown.lots.map(lot => lot.day), [20250701]);
  const short = replay([row('buy', 20250101, 5, 10), row('sell', 20250102, 6, 10)]);
  assert.equal(short.holdings[0].broken, true); assert.equal(short.holdings[0].qty, 5); assert.match(short.problems[0].text, /sells 6, but only 5 were held/);
  assert.equal(relieve([{ qty: 1, cost: 1 }], 2), null); assert.equal(relieve([{ qty: 0.3, cost: 3 }], 0.1 + 0.2).lots.length, 0);
});
test('worth over time: money that comes in is not a gain, and a split changes nothing', () => {
  const days = [20250101, 20250102, 20250103, 20250106, 20250107, 20250108], prices = { 20250101: 10, 20250102: 11, 20250103: 11, 20250106: 22, 20250107: 22, 20250108: 11 };
  // Prices are adjusted for the split on the 6th, so 100 before it reads 10.
  const line = worth([row('buy', 20250101, 1, 100), row('split', 20250103, 10), row('buy', 20250105, 10, 22), row('dividend', 20250107, 20, 1.1)], days, () => ({ on: day => prices[day] ?? null }));
  assert.deepEqual(line.map(item => Math.round(item.value)), [100, 110, 110, 440, 440, 220]); near(line[3].step, 440 / (110 + 220) - 1); near(line[4].step, 22 / 440); near(line.at(-1).step, -0.5);
  const [year] = worthByYear(line); near(year.gain, 220 + 22 - 320); near(year.value, line.at(-1).level - 1);
  // An account with cash of its own only grows by what it earns.
  const funded = worth([row('deposit', 20250101, 1, 1_000), row('buy', 20250102, 10, 11)], days, () => ({ on: day => prices[day] })); near(funded[1].value, 1_000); near(funded.at(-1).value, 1_000); near(funded[3].value, 1_110);
  near(sameMoney([{ day: 1, amount: -100 }, { day: 2, amount: 50 }], day => day * 10, 30), (10 - 2.5) * 30);
  const base = Array.from({ length: 100 }, (_, index) => Math.sin(index) / 50); near(moveWith(base.map(step => step * 1.5 + 0.001), base), 1.5); assert.equal(moveWith([0.1], [0.1]), null);
});
test('tax: how long you held it, the free part, losses and years', () => {
  assert.equal(taxYear(20260331), 2025); assert.equal(taxYear(20260401), 2026); assert.equal(taxYearName(2026), '2026-27'); assert.equal(addMonths(20240131, 1), 20240229);
  // "More than 12 months": exactly a year is still short.
  assert.equal(lotTax('equity', 20250110, 20260110).long, false); assert.deepEqual([lotTax('equity', 20250110, 20260111).long, lotTax('equity', 20250110, 20260111).rate, lotTax('equity', 20250110, 20260110).turns], [true, 12.5, 20260111]);
  assert.deepEqual([lotTax('equity', 20230101, 20240701).rate, lotTax('equity', 20240601, 20240701).rate], [10, 15]); assert.equal(lotTax('debt', 20230401, 20280101).long, false); assert.equal(lotTax('debt', 20230331, 20280101).long, true); assert.equal(lotTax('none', 20230331, 20280101), null);
  assert.equal(lotTax('other', 20240101, 20251201).long, false); assert.equal(lotTax('listed', 20240801, 20251201).long, true);
  const lots = parts => lotsSold(parts.map(([kind, bought, sold, gain], index) => ({ key: kind + index, name: kind, account: 'Main', day: sold, parts: [{ bought, qty: 1, cost: 1_000, net: 1_000 + gain }] })), sale => sale.name, TAX_RULES);
  const [plain] = taxYears(lots([['equity', 20240101, 20260501, 225_000], ['equity', 20260401, 20260601, 50_000]])); near(plain.freeUsed, 125_000); near(plain.tax, 100_000 * 0.125 + 50_000 * 0.2);
  // A long-term loss can't be set against a short-term gain. It waits for the next years.
  const [first, second] = taxYears(lots([['equity', 20240101, 20260501, -40_000], ['equity', 20260401, 20260601, 50_000], ['equity', 20240101, 20270501, 200_000]])); near(first.tax, 10_000); near(first.left.long, 40_000); near(second.usedOld, 40_000); near(second.tax, 35_000 * 0.125); near(second.left.long, 0);
  const [short] = taxYears(lots([['equity', 20260401, 20260601, -30_000], ['equity', 20240101, 20260501, 20_000], ['debt', 20250101, 20260501, 25_000]])); near(short.tax, 0); near(short.left.short, 0); near(short.freeUsed, 15_000);
  const old = taxYears(lots([['equity', 20140301, 20150501, -1_000], ['equity', 20240401, 20250501, 500_000]])); near(old.at(-1).usedOld, 0); near(old.at(-1).left.long, 0);
  near(taxYears(lots([['coin', 20260401, 20260501, -900], ['coin', 20260401, 20260601, 1_000]]))[0].tax, 300);
});
test('files: dates, words and numbers the way brokers write them', () => {
  assert.deepEqual(['2026-02-03', '03-02-2026', '03/02/26', '3 Feb 2026', '03-FEB-2026', '2026-02-03T09:15:00', '20260203'].map(text => readDay(text)), Array(7).fill(20260203)); assert.equal(readDay('02/03/2026', 'MDY'), 20260203); assert.equal(readDay('31-02-2026'), null);
  assert.deepEqual(['B', 'buy', 'Purchase - Systematic', 'SIP Instalment 4', 'Redemption', 'SELL', 'IDCW payout', 'IDCW Reinvestment', 'Money in', 'zzz'].map(readKind), ['buy', 'buy', 'buy', 'sip', 'sell', 'sell', 'dividend', 'buy', 'deposit', null]);
  const file = readFile('tradebook.csv', 'Client ID,AB1234\n\nsymbol,isin,trade_date,exchange,segment,trade_type,quantity,price\nINFY,INE009A01021,2026-02-03,NSE,EQ,buy,10,"1,500.50"\nINFY,INE009A01021,2026-02-03,NSE,EQ,buy,30,1502\nNIFTY26FEBFUT,,2026-02-03,NFO,FO,buy,75,24000\nINFY,INE009A01021,bad,NSE,EQ,sell,1,1\n');
  assert.equal(file.what, 'csv'); assert.deepEqual([file.map.symbol, file.map.isin, file.map.day, file.map.kind, file.map.qty, file.map.price], [0, 1, 2, 5, 6, 7]);
  const rows = csvRows(file, { map: file.map }), good = rows.filter(item => !item.why); assert.equal(good.length, 2); assert.match(rows[2].why, /futures/); assert.match(rows[3].why, /can't read the date "bad"/);
  const [joined] = joinFills(good.map(item => ({ ...item, key: INFY }))); assert.deepEqual([joined.qty, joined.fills], [40, 2]); near(joined.price, (15_005 + 45_060) / 40);
  for (const [text, words] of [['', /empty/], ['{"a":1}', /something else/], ['a,b\n1,2', /No line with headings/], ['{"format":"nw-market-workspace-backup-v1","sha256":"0","payload":{}}', /check number/]]) assert.throws(() => readFile('x', text), words);
});

test('an old backup gives the same holdings, gains, cash and yearly return', async t => {
  const { app, ask } = await program(t);
  const demo = buildDemoSamplePortfolioPayload('2026-12-21'), portfolio = demo.portfolio ?? demo.portfolios?.[0] ?? demo;
  const events = [{ id: 'e1', type: 'DEPOSIT', date: '2025-01-01', sequenceIndex: 0, amount: 500_000 }, { id: 'e2', type: 'DIVIDEND', date: '2026-12-01', sequenceIndex: 5, amount: 95, instrumentKey: 'NSE:RELIANCE' }, { id: 'e3', type: 'BONUS', date: '2026-12-02', sequenceIndex: 0, instrumentKey: 'NSE:RELIANCE', numerator: 1, denominator: 1 }, { id: 'e4', type: 'FEE', date: '2026-12-03', sequenceIndex: 0, amount: 300 }, { id: 'e5', type: 'WITHDRAWAL', date: '2026-12-04', sequenceIndex: 0, amount: 1_000 }];
  const file = { format: 'nw-market-portfolio-account-v1', portfolio: { ...portfolio, name: 'Old account', manualPriceMarks: portfolio.manualPriceMarks ?? {} }, events };
  const seen = await ask('/portfolio/open', { name: 'old.json', text: JSON.stringify(file) });
  assert.equal(seen.what, 'account'); assert.equal(seen.fresh, portfolio.transactions.length + events.length); assert.deepEqual(seen.bad, []); assert.deepEqual(seen.short, []);
  await ask('/portfolio/import', { id: seen.id });
  const old = replayAccountEvents(portfolio.transactions, events, {}, '2026-12-22'), mine = replay(app.store.all('SELECT * FROM trades ORDER BY day,seq,id'));
  near(mine.accounts[0].cash, old.cash, 1e-6); near(mine.accounts[0].realized, old.realized, 1e-6); near(mine.accounts[0].dividends, old.dividends); near(mine.accounts[0].charges, old.expenses);
  assert.equal(mine.holdings.length, old.positions.length); const sorted = list => list.map(item => [item.units ?? item.qty, item.basis ?? item.cost, item.realized].map(value => Math.round(value * 1e4) / 1e4).join('/')).sort(); assert.deepEqual(sorted(mine.holdings), sorted(old.positions));
  // Without the events, against the old page's other counter.
  const plain = replayPortfolio(portfolio.transactions), bare = replay(portfolio.transactions.map(item => ({ id: item.id, account: 'A', day: Number(item.date.replaceAll('-', '')), kind: item.type.toLowerCase(), key: item.instrumentKey, qty: item.quantity, price: item.price, charges: item.fee })).sort((a, b) => a.day - b.day));
  near(bare.holdings.reduce((sum, item) => sum + item.cost, 0), plain.totalRemainingCostBasis, 0.05); near(bare.accounts[0].realized, plain.totalRealizedPnL, 0.05);
  const view = await ask('/portfolio?account=Old%20account'), today = '2026-12-22'; assert.equal(view.totals.priced, view.totals.all);
  near(view.totals.xirr, calcXirr([{ date: '2025-01-01', amount: -500_000 }, { date: '2026-12-04', amount: 1_000 }, { date: today, amount: view.totals.value }]).rate, 1e-9);
  // The same file again adds nothing, and one click takes the import back.
  assert.equal((await ask('/portfolio/open', { name: 'old.json', text: JSON.stringify(file) })).fresh, 0);
  const payload = { createdAt: '2026-12-20T00:00:00Z', activePortfolioId: 'p', accounts: [{ portfolio: file.portfolio, events }], archive: { big: true } }, whole = { format: 'nw-market-workspace-backup-v1', sha256: createHash('sha256').update(JSON.stringify(payload)).digest('hex'), payload };
  assert.deepEqual(['what', 'count', 'fresh'].map(name => app.portfolio.open('w.json', JSON.stringify(whole))[name]), ['workspace', seen.count, 0]);
  const [batch] = await ask('/portfolio/imports'); await ask('/portfolio/imports/' + batch.id, undefined, 'DELETE'); assert.equal((await ask('/portfolio')).count, 0); assert.deepEqual(await ask('/portfolio/imports'), []);
});
test('your own rows: checked, changed, and never left with a sale of nothing', async t => {
  const { app, ask, until } = await program(t), add = body => ask('/trades', { account: 'Main', ...body });
  const { id } = await add({ kind: 'buy', key: INFY, day: '2025-06-02', qty: 10, price: 1_500, charges: 20 }); await add({ kind: 'sell', key: INFY, day: '2026-01-05', qty: 4, price: 1_600, charges: 10 });
  await assert.rejects(ask('/trades/remove', { ids: [id] }), /only 0 were held/); await assert.rejects(add({ id, kind: 'buy', key: INFY, day: '2025-06-02', qty: 3, price: 1_500 }), /sells 4, but only 3/); assert.equal((await ask('/portfolio')).holdings[0].qty, 6);
  for (const [body, words] of [[{ kind: 'gift' }, /Choose what happened/], [{ kind: 'buy', key: INFY, day: '2027-01-01', qty: 1, price: 1 }, /still to come/], [{ kind: 'buy', key: INFY, day: '2025-02-30', qty: 1, price: 1 }, /Choose the date/], [{ kind: 'buy', key: 'NSE_EQ|NOPE', day: '2025-02-03', qty: 1, price: 1 }, /Choose what you bought/], [{ kind: 'buy', key: INFY, day: '2025-02-03', qty: 0, price: 1 }, /quantity/], [{ kind: 'split', key: INFY, day: '2025-02-03', qty: 1 }, /changes nothing/]]) await assert.rejects(async () => add(body), words);
  await add({ kind: 'buy', key: 'GOLD|22', day: '2025-06-02', qty: 50, price: 7_800 }); await add({ kind: 'buy', key: 'CASH|OMR', day: '2025-06-02', qty: 650, price: 220 }); await add({ kind: 'buy', key: 'OWN|Flat <b>', day: '2025-06-02', qty: 1, price: 1e6 }); await add({ kind: 'sip', key: 'FUND|100001', day: '2025-06-02', qty: 100.1234, price: 30 });
  await until(async () => (await ask('/portfolio')).holdings.filter(item => item.value !== null).length === 4, 'prices of the fund, gold and cash');
  const view = await ask('/portfolio'), by = Object.fromEntries(view.holdings.map(item => [item.key, item])), gold = app.live.get('METAL|XAU').ltp;
  near(by['GOLD|22'].price, gold * 22 / 24, 1e-6); near(by['CASH|OMR'].value, 650 * app.live.get('FX|OMR/INR').ltp, 1e-6); assert.equal(by['OWN|Flat b'].value, null); assert.match(view.todo.map(item => item.text).join(' '), /No price for Flat b/); assert.equal(by['FUND|100001'].mix, 'Equity funds'); assert.equal(by['GOLD|22'].tax, 'other');
  await ask('/portfolio/holding', { key: 'OWN|Flat b', price: 1_200_000, mix: 'Property' }); const again = await ask('/portfolio'); assert.equal(again.holdings.find(item => item.key === 'OWN|Flat b').gain, 200_000); near(again.mix.reduce((sum, item) => sum + item.share, 0), 100, 1e-6); assert.ok(again.mix.some(item => item.name === 'Property'));
  assert.ok(app.ownShares().some(share => share.key === INFY)); assert.ok(app.live.keptKeys().has('METAL|XAU'));
  assert.deepEqual((await ask('/scan', { rule: 'PRICE > 0', universe: 'holdings' })).rows.map(item => item.key), [INFY]);
});
test('missing dividends and bonuses are offered once, and a sale can be tried without making it', async t => {
  const { app, ask, until } = await program(t), share = app.symbols.shares().find(item => /^NSE_EQ\|INE/.test(item.key)), add = body => ask('/trades', { account: 'Main', key: share.key, ...body });
  app.store.run('INSERT OR REPLACE INTO company VALUES (?,?,?,?)', share.isin, 'actions', JSON.stringify({ data: [{ day: 20250814, type: 'DIVIDEND', text: 'Dividend - Rs 5 Per Share', amount: 5, factor: 1 }, { day: 20260210, type: 'BONUS', text: 'Bonus 1:1', amount: null, factor: 0.5 }, { day: 20260814, type: 'DIVIDEND', text: 'Dividend - Rs 3 Per Share', amount: 3, factor: 1 }, { day: 20261229, type: 'DIVIDEND', text: 'later', amount: 9, factor: 1 }] }), app.clock.now());
  await add({ kind: 'buy', day: '2025-01-06', qty: 10, price: 100 }); await add({ kind: 'dividend', day: '2025-08-30', qty: 10, price: 5 });
  const missing = await ask('/portfolio/missing'); assert.deepEqual(missing.map(item => [item.kind, item.day, item.qty, item.price]), [['dividend', 20260814, 20, 3], ['bonus', 20260210, 1, null]]);
  await ask('/portfolio/missing', { ids: [missing[1].id] }); await ask('/portfolio/missing', { ids: [missing[0].id], dismiss: true }); assert.deepEqual(await ask('/portfolio/missing'), []); assert.equal((await ask('/portfolio')).holdings[0].qty, 20);
  await add({ kind: 'buy', day: '2026-11-02', qty: 10, price: 100 });
  const tried = await ask('/portfolio/try', { key: share.key, qty: 25, price: 1_000_000 / 25 }); near(tried.gain, 1_000_000 - 1_500); assert.deepEqual(tried.parts.map(part => part.long), [true, false, false]); assert.ok(tried.tax > 0 && tried.later > 20261222 && tried.laterTax < tried.tax); assert.equal((await ask('/trades')).length, 4);
  assert.match(await ask('/portfolio/try', { key: share.key, qty: 99, price: 1 }).then(() => '', error => error.message), /You hold 30/);
  const taxed = await ask('/portfolio/tax'); assert.equal(taxed.open.length, 3); assert.equal(taxed.years[0].name, '2026-27'); assert.equal(taxed.years.length, 1);
  await ask('/docs/plan/tax', { rules: { equityShort: 25, nonsense: 4 } }, 'PUT'); assert.equal((await ask('/portfolio/tax')).rules.equityShort, 25); assert.equal((await ask('/portfolio/tax')).rules.nonsense, undefined);
  await until(async () => (await ask('/portfolio/returns')).years.length === 2, 'returns');
  const past = await ask('/portfolio/returns'); assert.deepEqual(past.years.map(item => item.year), [2026, 2025]); assert.ok(past.years.every(item => Number.isFinite(item.value) && Number.isFinite(item.index))); assert.ok(past.whole.xirr > 0 && past.whole.sameXirr !== null); assert.equal(past.line.length > 400, true); assert.equal(past.risk.biggest.share, 100); assert.ok(Number.isFinite(past.risk.moves)); assert.deepEqual(past.missing, []);
  near(past.whole.value, (await ask('/portfolio')).totals.value, 1);
});
test('a broker file: known shares, unknown names, repeats and undo', async t => {
  const { ask } = await program(t), text = 'Trade Date,Symbol,Type,Qty,Price,Exchange\n03/11/2026,INFY,Buy,5,1500,NSE\n03/11/2026,INFY,Buy,5,1510,NSE\n25/11/2026,RELIANCE-EQ,Buy,2,1200,NSE\n26/11/2026,OLDNAME,Buy,1,50,NSE\n27/11/2026,INFY,Sell,40,1600,NSE\n';
  const seen = await ask('/portfolio/open', { name: 'book.csv', text }); assert.deepEqual([seen.count, seen.fresh, seen.unknown, seen.order], [4, 4, ['OLDNAME'], 'DMY']); assert.match(seen.short[0], /INFY on 2026-11-27: sells 40, but only 10 were held/);
  assert.equal((await ask('/portfolio/preview', { id: seen.id, join: false })).count, 5); await ask('/portfolio/import', { id: seen.id, account: 'Broker' });
  const view = await ask('/portfolio'); assert.deepEqual(view.accounts, ['Broker']); assert.equal(view.holdings.find(item => item.key === INFY).broken, true); assert.equal(view.holdings.find(item => item.key === RELIANCE).qty, 2); assert.match(view.todo[0].text, /INFY: more sold than bought/);
  // A name nobody knows can be told once what it is.
  await ask('/portfolio/holding', { key: 'OWN|NSE:OLDNAME', is: RELIANCE }); assert.equal((await ask('/portfolio')).holdings.find(item => item.key === RELIANCE).qty, 3);
  assert.equal((await ask('/portfolio/open', { name: 'book.csv', text }).then(again => ask('/portfolio/preview', { id: again.id, account: 'Broker' }))).held, 3);
  const [batch] = await ask('/portfolio/imports'); await ask('/portfolio/imports/' + batch.id, undefined, 'DELETE'); assert.equal((await ask('/portfolio')).count, 0);
  const lists = { schema: 'market-lists-v1', savedAt: '2026-12-20T00:00:00Z', lists: { stocks: ['NSE:INFY'], funds: ['100001'], notes: { notes: { 'NSE:INFY': { text: 'Buy below 1,150', updatedAt: '2026-01-01T00:00:00Z' } } }, goldAndCash: [{ id: 'a', kind: 'gold', quantity: 10, paid: 70_000, karat: 22 }, { id: 'b', kind: 'cash', quantity: 5_000, paid: null, currency: 'INR' }] } };
  const old = await ask('/portfolio/open', { name: 'lists.json', text: JSON.stringify(lists) }); assert.deepEqual([old.what, old.count, old.lists.stocks, old.lists.notes], ['lists', 2, 1, 1]); await ask('/portfolio/import', { id: old.id });
  assert.deepEqual((await ask('/docs/list/old-stocks')).keys, [INFY]); assert.equal((await ask('/docs/note/case-NSE_EQ-INE009A01021')).text, 'Buy below 1,150'); assert.deepEqual((await ask('/portfolio')).holdings.map(item => [item.key, item.qty]).sort(), [['CASH|INR', 5_000], ['GOLD|22', 10]]);
  const [last] = await ask('/portfolio/imports'); await ask('/portfolio/imports/' + last.id, undefined, 'DELETE'); assert.equal(await ask('/docs/list/old-stocks'), null); assert.equal((await ask('/portfolio')).count, 0);
});
test('results: the newest quarter against a year ago, and issues with their details', async t => {
  const { app, ask, until } = await program(t); await ask('/docs/list/my-list', { name: 'My list', keys: [INFY] }, 'PUT');
  await until(async () => (await ask('/results')).rows.length === 1, 'results'); const [mine] = (await ask('/results')).rows; assert.equal(mine.symbol, 'INFY'); assert.ok(mine.period > 202600 && mine.sales > 0 && mine.profit !== null);
  assert.ok((await ask('/results?who=all')).rows.length >= 1); await app.jobs.runNow('ipos'); const issue = await ask('/ipos/sample-d'); assert.deepEqual([issue.status, issue.lot_size, issue.listing_price, issue.problem], ['listed', 100, 121.5, null]); await assert.rejects(ask('/ipos/nothing'), /no longer listed/);
});
test('on a new PC a tradebook waits for the first fund list, and is refused when the list can\'t be had', async t => {
  // The layout of a Zerodha tradebook, with made-up trades.
  const head = 'symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time\n';
  const share = 'INFY,INE009A01021,2026-02-03,NSE,EQ,EQ,buy,false,10.000000,1500.500000,70001,1300000000001,2026-02-03T09:20:11\n', fund = 'SAMPLE FUND - DIRECT PLAN,INF123A01AB7,2026-02-03,BSE,MF,,buy,false,12.345000,81.004300,80001,99001,\n';
  const { app, ask, market } = await program(t, { token: null, pull: false }), open = text => ask('/portfolio/open', { name: 'tradebook.csv', text });
  assert.equal(app.store.get('SELECT COUNT(*) AS n FROM schemes').n, 0);
  market.fault.reply = url => (/mfapi|amfi/.test(url.hostname) ? new Response('', { status: 503 }) : null);
  await assert.rejects(open(head + fund), /have not arrived yet/); assert.deepEqual((await open(head + share)).unknown, []);
  market.fault.reply = null; const [seen, twin] = await Promise.all([open(head + share + fund), open(head + share + fund)]);
  for (const each of [seen, twin]) { assert.deepEqual(each.unknown, []); assert.deepEqual(each.rows.map(item => item.key), [INFY, 'FUND|100001']); }
});
