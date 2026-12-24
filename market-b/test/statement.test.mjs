/** The account statement of CAMS and KFintech. The files are written by the test itself, with invented names and figures. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readStatement } from '../../src/market-b/statementFile.js';
import { program } from './program.mjs';
import { FLEXI as ONE, makePdf, PAYER as TWO, statementPages } from './statementPdf.mjs';

const read = (funds, options, password) => readStatement(makePdf(statementPages(funds, options), password), password);

test('a statement with a password becomes trades with their costs, and every unit adds up', async () => {
  for (const kind of ['cams', 'kfin']) for (const perPage of [60, 34]) {
    const { rows, ...about } = await read([ONE, TWO], { kind, perPage }, 'pass word 1');
    assert.deepEqual(about, { format: 'market-b-statement-v1', from: 20150101, to: 20261221, funds: 2, folios: 1, warnings: [], opening: [], undone: 1, tax: 143.6 }, kind + perPage);
    const mine = rows.filter(row => row.said.isin === ONE.isin).map(row => [row.day, row.kind, row.qty, Number(row.price.toFixed(4)), row.charges, row.note]);
    assert.deepEqual(mine, [[20240105, 'buy', 100, 99.995, 0.5, 'Folio 1234567890/12'], [20240205, 'sip', 40, 124.9938, 0.25, 'Folio 1234567890/12'], [20240801, 'sell', 30, 150, 0.05, 'Folio 1234567890/12, tax taken Rs 93.60'], [20240910, 'buy', 40, 160, 0, 'Folio 1234567890/12']]);
    assert.deepEqual(rows.filter(row => row.said.isin === TWO.isin).map(row => [row.day, row.kind, row.qty, row.price, row.charges]), [[20230110, 'buy', 1000, 10, 0], [20230310, 'dividend', 1, 500, 50], [20230410, 'buy', 100, 12.5, 0]]);
    assert.deepEqual([...new Set(rows.map(row => row.said.symbol))].sort(), ['Example Dividend Fund - IDCW Payout', 'Example Flexi Cap Fund - Direct Plan - Growth']);
    assert.ok(!/someone|ABCDE1234F/i.test(JSON.stringify(rows)), 'nothing personal goes further');
  }
});
test('the password is asked for, a wrong one is refused, and other files say what they are', async () => {
  const bytes = makePdf(statementPages([ONE]), 'right');
  await assert.rejects(readStatement(bytes), error => error.needsPassword && /has a password/.test(error.message)); await assert.rejects(readStatement(bytes, 'wrong'), error => error.needsPassword && /does not open/.test(error.message));
  await assert.rejects(readStatement(Buffer.from('%PDF-1.4 nothing here')), /damaged/); await assert.rejects(read([ONE], { title: 'Consolidated Account Summary' }), /choose "Detailed"/); await assert.rejects(read([ONE], { title: 'NSDL Consolidated Account Statement' }), /NSDL or CDSL/);
  await assert.rejects(readStatement(makePdf([[[50, 700, 'A letter about something else']]])), /No funds were found/); await assert.rejects(readStatement(makePdf([[]])), /no text in it/);
});
test('what does not add up is said: a missing row, units from before the period, a sign printed the wrong way', async () => {
  const gap = await read([{ ...ONE, rows: ONE.rows.filter(row => row[0] !== '05-Feb-2024') }]); assert.deepEqual(gap.warnings.map(({ day, off }) => [day, off]), [[20240305, 40]]);
  const cut = await read([{ ...ONE, rows: ONE.rows.slice(0, -1) }]); assert.deepEqual(cut.warnings.map(({ day, off }) => [day, off]), [[null, 40]]);
  const later = await read([{ ...TWO, open: '50.000', close: '1,050.000', rows: [['10-Jan-2023', 'Purchase', '10,000.00', '1,000.000', '10.0000', '1,050.000']] }]); assert.deepEqual(later.opening, [{ name: TWO.name, units: 50 }]); assert.deepEqual(later.warnings, []);
  const sign = await read([{ ...TWO, close: '1,000.000', rows: [['10-Jan-2023', 'Purchase', '10,000.00', '1,000.000', '10.0000', '1,000.000'], ['11-Jan-2023', 'Redemption', '(1,000.00)', '(100.000)', '10.0000', '900.000'], ['12-Jan-2023', 'Redemption - Reversed', '(1,000.00)', '(100.000)', '10.0000', '1,000.000']] }]); assert.deepEqual(sign.warnings, []); assert.equal(sign.undone, 1); assert.equal(sign.rows.length, 1);
});
test('odd layouts: a wrapped fund name and ISIN, dates printed twice, transfers between funds, bonus units', async () => {
  const wrapped = await read([{ ...ONE, twice: true, lines: ['128 EXDGG-Example Flexi Cap Fund - Direct', 'Plan-Growth - ISIN: INF123A01AB7 (Advisor:', 'ARN-00001)'] }]); assert.equal(wrapped.warnings.length, 0); assert.deepEqual(wrapped.rows[0].said, { isin: ONE.isin, symbol: 'Example Flexi Cap Fund - Direct Plan-Growth' }); assert.equal(wrapped.rows.length, 4);
  const more = await read([{ ...TWO, close: '1,150.000', rows: [['10-Jan-2023', 'S T P In (From Example Liquid Fund)', '10,000.00', '1,000.000', '10.0000', '1,000.000'], ['10-Feb-2023', 'Bonus units', '', '500.000', '', '1,500.000'], ['10-Mar-2023', 'Systematic Withdrawal', '(3,500.00)', '(350.000)', '10.0000', '1,150.000']] }], { kind: 'kfin' });
  assert.deepEqual(more.rows.map(row => [row.kind, row.qty]), [['buy', 1000], ['bonus', 0.5], ['sell', 350]]); assert.deepEqual(more.warnings, []);
});
test('in the whole program: funds are found by either of their numbers, the same statement adds nothing twice, and it can be taken back', async t => {
  const { app, ask, until } = await program(t); await app.funds.refreshAll();
  const found = await read([ONE, TWO, { ...ONE, folio: '99', name: 'Example Closed Fund', isin: 'INF123A01XX9', code: 'ZZ1' }]), body = { name: 'cas.pdf', text: JSON.stringify(found), account: 'Funds' };
  const seen = await ask('/portfolio/open', body); assert.deepEqual([seen.what, seen.count, seen.fresh, seen.accounts, seen.unknown, seen.left], ['statement', 11, 11, ['Funds'], ['Example Closed Fund'], 0]); assert.deepEqual([seen.statement.funds, seen.statement.folios, seen.statement.warnings], [3, 2, []]);
  const { batch } = await ask('/portfolio/import', { id: seen.id, account: 'Funds' }), held = app.store.all('SELECT key,kind,qty FROM trades ORDER BY id'); assert.equal(held.length, 11);
  const units = key => held.filter(row => row.key === key).reduce((sum, row) => sum + ({ buy: 1, sip: 1, sell: -1 }[row.kind] ?? 0) * row.qty, 0); assert.equal(units('FUND|100001'), 150); assert.equal(units('FUND|100003'), 1_100); assert.equal(units('OWN|Example Closed Fund'), 150);
  await until(async () => (await ask('/portfolio')).holdings.find(row => row.key === 'FUND|100001').value > 0, 'the price of the fund');
  const again = await ask('/portfolio/open', body); assert.deepEqual([again.fresh, again.held], [0, 11]);
  await ask('/portfolio/imports/' + batch, undefined, 'DELETE'); assert.equal(app.store.all('SELECT * FROM trades').length, 0);
});
