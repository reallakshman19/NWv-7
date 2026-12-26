/** What happens when a source stops: who takes over, what the reader is told, and that the first one is asked again. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { HOSTS } from '../server/net.mjs';
import { readAmfi } from '../server/sources/funds.mjs';
import { takeOut } from '../server/secondHistory.mjs';
import { program } from './program.mjs';

const INFY = 'NSE_EQ|INE009A01021', RELIANCE = 'NSE_EQ|INE002A01018', NIFTY = 'NSE_INDEX|Nifty 50', GOLD = 'NSE_EQ|IN0099000011', TRUST = 'NSE_EQ|INE8000S1010', LOAN = 'NSE_EQ|IN0090000013', BOND = 'NSE_EQ|INE8002S7015';
const down = (status = 503) => new Response('{}', { status }), lost = () => { throw new TypeError('fetch failed'); };
/** Lets a test break single NSE tools: `broken(name, input)` says which. */
function breakNse(app, broken) { const { nse } = app, names = { liveIndices: 'indices', goldBonds: 'gold', small: 'small', quote: 'quote', shareHistory: 'history', closingBell: 'bell' }; for (const [method, name] of Object.entries(names)) { const own = nse[method]; nse[method] = (...input) => { if (broken.has(name)) throw Object.assign(new Error('NSE answered 502'), { status: 502 }); return own(...input); }; } }
const age = (app, key) => app.clock.now() - (app.live.get(key)?.t ?? 0);

test('gold bonds, trusts and government bonds are known and priced, with a token and without, and stay out of the shares', async t => {
  for (const token of [undefined, null]) {
    const { app, ask } = await program(t, token === null ? { token, pull: false } : { pull: false }); app.live.keep('list', [LOAN, BOND]); await app.runBoard(true);
    for (const [key, price] of [[GOLD, 9800], [TRUST, 390], [LOAN, 101], [BOND, 1010]]) { const quote = app.live.get(key); assert.ok(Math.abs(quote.ltp / price - 1) < 0.2, key); assert.ok(quote.prev > 0); }
    assert.deepEqual((await ask('/search?q=SGBMAR')).map(row => [row.symbol, row.kind]), [['SGBMAR99X', 'Gold bond']]); assert.equal((await ask('/search?q=samplereit'))[0].kind, 'Property trust');
    const all = app.scans.run({ rule: 'PRICE > 0', columns: ['PRICE'] }); assert.ok(!all.rows.some(row => /SGB|SAMPLE/.test(row.symbol))); assert.equal(all.looked, 614);
    const { up, down: fell, same } = app.board.breadth(); assert.ok(up + fell + same <= 614);
    assert.deepEqual(app.scans.run({ rule: 'PRICE > 0', universe: 'trusts', sort: 'PRICE' }).rows.map(row => row.symbol), ['SGBMAR99X', 'SGBDEC98I', 'SAMPLEREIT', 'SAMPLEINV']);
  }
});
test('without a token, small firms are in the scans too', async t => {
  const { app, calls } = await program(t, { token: null, pull: false }); await app.runBoard(true); const found = app.scans.run({ rule: 'PRICE > 0', universe: 'small' });
  assert.equal(found.looked, 14); assert.equal(found.found, 14); const asked = calls('cmmkt'); app.live.keep('list', []); await app.runBoard(true); assert.ok(calls('cmmkt') - asked < 45, 'they are asked every ten minutes, not every time');
});
test('a bond or trust in the portfolio counts and is taxed as what it is, and a broker\'s file finds it', async t => {
  const { app, ask } = await program(t); for (const [key, price] of [[GOLD, 9000], [TRUST, 380], [LOAN, 100]]) await ask('/trades', { kind: 'buy', key, day: '2026-02-03', qty: 10, price, account: 'Main' });
  assert.equal(app.live.get(LOAN), null); assert.equal(await app.board.fillNew(), 1, 'what was just added gets its price without waiting for the next round'); assert.equal(await app.board.fillNew(), 0);
  const all = await ask('/portfolio'), of = symbol => { const { mix, tax, value, price } = all.holdings.find(row => row.symbol === symbol); assert.ok(value > 0 && Math.abs(value - price * 10) < 0.01); return [mix, tax]; };
  assert.deepEqual(of('SGBMAR99X'), ['Gold', 'listed']); assert.deepEqual(of('SAMPLEREIT'), ['Other', 'equity']); assert.deepEqual(of('742GS2090'), ['Debt', 'listed']);
  assert.equal(app.portfolio.find({ symbol: 'SGBMAR99X-GB' }), GOLD); assert.equal(app.portfolio.find({ isin: 'INE8000S1010' }), TRUST);
  const page = await ask('/company?key=' + encodeURIComponent(TRUST)); assert.equal(page.paper, 'Property trust'); assert.equal(page.problem, null);
});
test('a symbol added on a weekend gets its last close, without a token too', async t => {
  const { app, later } = await program(t, { token: null }); later(5 * 86_400_000 + 3_600_000 * 2); assert.equal(app.clock.session().phase, 'closed'); app.live.keep('list', [BOND, 'MCX_FO|3']); assert.equal(await app.board.fillNew(), 2); assert.ok(app.live.get(BOND).ltp > 0); assert.ok(app.live.get('MCX_FO|3').ltp > 0);
});
test('a trust names its payout and then the parts, and only the payout counts', async () => {
  const { readAction } = await import('../server/calc/company.mjs'), row = purpose => readAction({ exDate: '2026-05-02', actionType: 'DIVIDEND', purpose, adjustmentFactor: 1 }).amount;
  assert.equal(row('Distribution - Rs 5.50 Per Unit Comprises Of Re 0.80 Per Unit As Interest And Rs 4.70 Per Unit As Dividend'), 5.5); assert.equal(row('Interim Dividend - Rs 3 Per Share/Special Dividend - Rs 2 Per Share'), 5);
});

test('prices: one missed minute keeps Upstox, the second hands over to NSE, and Upstox comes back by itself', async t => {
  const { app, ask, later, market } = await program(t); await app.runBoard(true); assert.equal(app.board.info().step, 'upstox'); const use = async () => (await ask('/in-use'))[0]; assert.equal((await use()).at, 0);
  market.fault.reply = url => (url.pathname === '/v3/market-quote/quotes' ? down() : null);
  later(60_000); await assert.rejects(app.runBoard(true)); assert.equal(app.board.info().step, 'upstox');
  later(60_000); await app.runBoard(true); assert.equal(app.board.info().step, 'nse'); assert.ok(age(app, RELIANCE) < 5 * 60_000); assert.ok((await ask('/scan', { rule: 'PRICE > 0' })).found > 500);
  const line = await use(); assert.equal(line.at, 1); assert.ok(line.problem); assert.match((await ask('/state')).board.source, /NSE/);
  // NSE allows about 40 questions a minute, so the next look is three minutes later, not one.
  const asked = market.asked.length; later(60_000); await app.runBoard(); assert.equal(market.asked.length, asked); market.fault.reply = null; later(3 * 60_000); await app.runBoard(); assert.equal(app.board.info().step, 'upstox'); assert.equal((await use()).problem, null);
});
test('prices: a part of NSE that fails doesn\'t stop the others', async t => {
  const { app } = await program(t, { token: null, pull: false }); app.live.keep('list', [GOLD, TRUST]); breakNse(app, new Set(['indices', 'gold', 'small'])); await app.runBoard(true);
  assert.equal(app.board.info().step, 'nse'); assert.ok(app.live.get(RELIANCE).ltp); assert.ok(app.live.get(TRUST).ltp); assert.ok(app.live.get(NIFTY)?.ltp, 'the index comes from price bars instead');
});
test('prices: with NSE down and no token, what you follow and the industries come from price bars', async t => {
  const { app, ask, market } = await program(t, { token: null, pull: false }); app.live.keep('list', [INFY]); market.fault.reply = url => (url.hostname === 'mcp.nseindia.in' ? down() : null);
  await app.runBoard(true); assert.equal(app.board.info().step, 'bars'); for (const key of [INFY, NIFTY, 'NSE_INDEX|Nifty IT']) assert.ok(age(app, key) < 5 * 60_000, key); const [line] = await ask('/in-use'); assert.equal(line.at, 2); assert.match(line.problem, /503/);
  market.fault.reply = lost; await assert.rejects(app.runBoard(true), /Could not connect/); assert.equal(app.board.info().step, 'kept'); assert.ok(app.live.get(INFY).ltp); assert.equal((await ask('/in-use'))[0].at, 3); assert.equal((await ask('/state')).board.step, 'kept');
  market.fault.reply = null; await app.runBoard(true); assert.equal(app.board.info().step, 'nse');
});

test('daily history: NSE steps in with two years, a bonus is taken out, and the rest comes when Upstox is back', async t => {
  const { app, ask, later, market } = await program(t, { pull: false }), bonus = market.shares.find(row => row.symbol !== 'INFY' && market.shares.indexOf(row) < 90 && hasBonus(row.symbol)), { key } = bonus;
  const truth = new Map(); { const other = await program(t, { pull: false }); for (const row of await other.app.history.days(key)) truth.set(row.day, row); }
  market.fault.reply = url => (url.pathname.startsWith('/v3/historical-candle/') ? down() : null);
  const rows = await app.history.days(key); assert.ok(rows.length > 450 && rows.length < 540, String(rows.length)); assert.equal(rows.at(-1).day, 20261221);
  for (const row of rows) { const { c, v } = truth.get(row.day); assert.ok(Math.abs(row.c / c - 1) < 1e-6, `${row.day}: ${row.c} is not ${c}`); assert.ok(Math.abs(row.v / v - 1) < 0.001); }
  assert.deepEqual([app.history.coverage(key).day.complete, app.history.gaps().find(row => row.key === key).error.slice(0, 8)], [0, 'From NSE']); const line = (await ask('/in-use')).find(row => row.what === 'Daily price history'); assert.equal(line.at, 1); assert.match(line.problem, /503/);
  const asked = market.asked.length; await app.history.days(key); assert.equal(market.asked.length, asked, 'not asked again at every click');
  market.fault.reply = null; later(11 * 60_000); assert.equal((await app.history.days(key)).length, truth.size); assert.equal(app.history.coverage(key).day.complete, 1); assert.equal((await ask('/in-use')).find(row => row.what === 'Daily price history').at, 0);
});
test('daily history: what is held stays, and only the missing days come from NSE', async t => {
  const { app, later, market } = await program(t, { pull: false }); await app.history.days(INFY); const before = app.store.days(INFY).length; app.store.run('DELETE FROM candles_day WHERE key=? AND day>20261210', INFY); app.store.run("UPDATE coverage SET last=20261210 WHERE key=? AND kind='day'", INFY); later(11 * 60_000);
  market.fault.reply = url => (url.pathname.startsWith('/v3/historical-candle/') ? lost() : null); await app.history.days(INFY); const rows = app.store.days(INFY); assert.equal(rows.length, before); assert.equal(rows.at(-1).day, 20261221); assert.equal(app.history.coverage(INFY).day.complete, 1);
  // Nothing anywhere: the held days still open.
  app.store.run("UPDATE coverage SET last=20261210 WHERE key=? AND kind='day'", INFY); later(11 * 60_000); market.fault.reply = lost; assert.equal((await app.history.days(INFY)).length, before);
});
test('daily history: a split since the last look brings the held days to the new scale', () => {
  assert.deepEqual(takeOut([[20260101, 100, 110, 90, 104, 10, 0], [20260105, 50, 52, 49, 51, 20, 0]], [{ day: 20260105, factor: 0.5 }, { day: 20260101, factor: 1 }]), [[20260101, 50, 55, 45, 52, 20, 0], [20260105, 50, 52, 49, 51, 20, 0]]);
});
test('daily history: the whole market in the background waits for Upstox and leaves NSE alone', async t => {
  const { app, market } = await program(t, { pull: false }); market.fault.reply = url => (url.pathname.startsWith('/v3/historical-candle/') ? down() : null); const other = app.symbols.bySymbol(market.shares[50].symbol).key;
  await assert.rejects(app.history.fillDays(other)); assert.ok(!market.asked.some(address => address.includes('bhavcopy'))); app.live.keep('list', [other]); await app.history.fillDays(other); assert.ok(app.store.days(other).length > 400, 'my own share does get it');
});

test('fund NAVs: AMFI steps in for MFapi with the same numbers, and known funds keep their names', async t => {
  const { app, ask, market } = await program(t, { pull: false }), nav = () => app.jobs.runNow('nav'); await nav(); const before = app.store.get('SELECT COUNT(*) AS n FROM schemes').n, name = app.store.get('SELECT name,isin FROM schemes WHERE code=120716');
  app.store.run('UPDATE schemes SET nav=1 WHERE code=120716'); market.fault.reply = url => (url.hostname === 'api.mfapi.in' ? down() : null); const run = await nav(); assert.equal(run.ok, 1); assert.match(run.note, /from AMFI/);
  const after = app.store.get('SELECT name,isin,nav FROM schemes WHERE code=120716'); assert.deepEqual([after.name, after.isin], [name.name, name.isin]); assert.ok(after.nav > 1); assert.equal(app.store.get('SELECT COUNT(*) AS n FROM schemes').n, before); assert.equal((await ask('/in-use')).find(row => row.what === 'Fund NAVs').at, 1);
  market.fault.reply = url => (/mfapi|amfi/.test(url.hostname) ? down() : null); assert.equal((await nav()).ok, 0); assert.equal((await ask('/in-use')).find(row => row.what === 'Fund NAVs').at, 2); assert.ok(app.store.get('SELECT nav FROM schemes WHERE code=120716').nav > 1);
  market.fault.reply = null; await nav(); assert.equal((await ask('/in-use')).find(row => row.what === 'Fund NAVs').at, 0);
});
test('AMFI\'s file is read by its kinds and fund houses', () => {
  const rows = readAmfi('Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date\r\n\r\nOpen Ended Schemes(Equity Scheme - Flexi Cap Fund (Growth))\r\n \r\nSample Mutual Fund\r\n\r\n111111;INF000A01AA1;-;Sample Flexi Fund;Direct Plan;Growth;12.3456;24-Dec-2026\r\n111112;-;INF000A01AB9;Sample Flexi Fund - IDCW;;;N.A.;24-Dec-2026\r\nClose Ended Schemes(Income)\r\n111113;-;INF000A01AB9;Old layout;1,234.5;24-Dec-2026\r\n111114;-;INF000A01AC7;Old layout;10.5;01-Feb-2026');
  assert.deepEqual(rows.map(row => [row.schemeCode, row.schemeName, row.fundHouse, row.schemeCategory, row.isinGrowth, row.isinDivReinvestment, row.nav, row.date]), [[111111, 'Sample Flexi Fund - Direct Plan - Growth', 'Sample Mutual Fund', 'Equity Scheme - Flexi Cap Fund (Growth)', 'INF000A01AA1', null, '12.3456', '24-12-2026'], [111114, 'Old layout', 'Sample Mutual Fund', 'Income', null, 'INF000A01AC7', '10.5', '01-02-2026']]);
});

test('the day in brief: worked out here, NSE adds two figures when it has them, and an earlier day can be read again', async t => {
  const { app, ask, later, market } = await program(t); await app.jobs.runNow('flows').catch(() => {}); await ask('/trades', { kind: 'buy', key: INFY, day: '2026-02-03', qty: 7, price: 1500, account: 'Main' });
  const early = await ask('/brief'); assert.deepEqual([early.day, early.final, early.nse], [20261222, false, null]); assert.deepEqual(early.indices.map(row => row.name), ['NIFTY 50', 'Bank NIFTY', 'India VIX']); assert.ok(early.count.up + early.count.down > 500); assert.ok(early.sectors.best.change >= early.sectors.worst.change);
  assert.ok(early.up[0].change >= early.up[1].change && early.down[0].change <= early.down[1].change && early.traded[0].value >= early.traded[1].value); assert.equal(typeof early.mine.change, 'number');
  await ask('/phone', { on: true, day: true, brief: true }, 'PUT'); later(4 * 3_600_000); await app.runBoard(true); const run = await app.jobs.runNow('brief'); assert.equal(run.ok, 1, run.note); assert.match(run.note, /NIFTY 50 [+-]\d/);
  const kept = await ask('/brief'); assert.deepEqual([kept.final, kept.nse.turnover, kept.nse.companies, kept.days], [true, 56789, 123.4, [20261222]]);
  for (let wait = 0; wait < 100 && !market.phone.length; wait += 1) await new Promise(resolve => setTimeout(resolve, 10)); assert.equal(market.phone.length, 1); const sent = JSON.stringify(market.phone[0]); assert.match(sent, /The day in brief: NIFTY 50/); assert.ok(!/INFY|Infosys|\bown\b|\bmy\b/i.test(sent), 'nothing of mine goes out');
  later(20 * 3_600_000); await app.runBoard(true); assert.equal((await ask('/brief')).day, 20261223); assert.equal((await ask('/brief?day=20261222')).nse.turnover, 56789); await assert.rejects(ask('/brief?day=20261215'), /not kept/); await assert.rejects(ask('/brief?day=1%20OR%201'), /Choose a day/);
});
test('the day in brief works without NSE\'s own figures, and a late one stays off the phone', async t => {
  const { app, ask, later, market } = await program(t); breakNse(app, new Set(['bell'])); await ask('/phone', { on: true, day: true }, 'PUT'); later(9 * 3_600_000); await app.runBoard(true); const run = await app.jobs.runNow('brief'); assert.equal(run.ok, 1, run.note);
  const kept = await ask('/brief'); assert.equal(kept.nse, null); assert.ok(kept.indices.length); await new Promise(resolve => setTimeout(resolve, 60)); assert.equal(market.phone.length, 0);
  assert.equal((await ask('/phone')).day, true); await ask('/phone', { day: false }, 'PUT'); assert.equal((await ask('/phone')).on, true);
});

test('a day whose close this PC missed has no brief, and says so once', async t => {
  const { app, ask, later } = await program(t); later(23 * 3_600_000); await app.runBoard(true); const run = await app.jobs.runNow('brief'); assert.deepEqual([run.ok, run.note], [1, 'None for 2026-12-22: this PC was off after NSE closed']); assert.deepEqual((await ask('/brief')).days, []);
});
test('every kind of data names what stands behind it, and none of it is Claude or a connector', async t => {
  const { ask } = await program(t), rows = await ask('/in-use'); assert.ok(rows.length >= 9); for (const row of rows) { assert.ok(row.names.length > 1, row.what); assert.ok(row.at >= 0 && row.at < row.names.length, row.what); assert.match(row.names.at(-1), /holds/); }
  assert.ok(![...HOSTS].some(host => /claude|anthropic/i.test(host)));
  // The words may be read, but no address and no library of theirs may be in the program or its page.
  const root = fileURLToPath(new URL('../../', import.meta.url)); for (const folder of ['market-b/server', 'src/market-b', 'src/market-s']) for (const file of fs.readdirSync(path.join(root, folder), { recursive: true })) if (/\.(?:m?jsx?|css|html)$/.test(file)) assert.ok(!/claude\.(?:ai|com)|anthropic|window\.claude/i.test(fs.readFileSync(path.join(root, folder, file), 'utf8')), file);
});

/** The made-up market gives a third of its shares a bonus. */
function hasBonus(symbol) { let hash = 2166136261; for (const letter of symbol) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619); return (hash >>> 0) % 3 === 0; }
