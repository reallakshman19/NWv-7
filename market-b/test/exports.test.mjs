import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { program } from './program.mjs';

const INFY = 'NSE_EQ|INE009A01021';
test('tables go to files at their time, each day in its own folder', async t => {
  const { app, ask, later } = await program(t);
  await ask('/trades', { kind: 'buy', key: INFY, day: '2026-02-03', qty: 10, price: 1500, charges: 2, account: 'Main' }); await app.runBoard(true);
  assert.equal(app.jobs.list().find(job => job.id === 'exports').ready, false); await assert.rejects(ask('/exports', {}), /Choose at least one table/);
  const { choices } = await ask('/exports'); assert.ok(['holdings', 'trades', 'gains', 'navs', 'flows', 'index-value', 'alerts', 'list:my-list', 'scan:volume-burst'].every(id => choices.some(item => item.id === id)));
  // Every table on offer can be written, also the empty ones.
  const all = await ask('/exports', { tables: choices.map(item => item.id), kind: 'json' }); assert.match(all.note, new RegExp(`^${choices.length} files`));
  const folder = path.join(app.paths.exports, '2026-12-22'); assert.equal(fs.readdirSync(folder).length, choices.length); for (const name of fs.readdirSync(folder)) assert.ok(Array.isArray(JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'))), name);
  await ask('/docs/settings/exports', { at: '18:50', kind: 'csv', tables: ['holdings', 'list:my-list', 'list:gone'] }, 'PUT');
  later(7 * 3_600_000); await app.jobs.check(); const job = app.jobs.list().find(item => item.id === 'exports'); assert.equal(job.last.ok, false); assert.match(job.last.note, /2 of 3 files written\. That table no longer exists/);
  const holdings = fs.readFileSync(path.join(folder, 'holdings.csv'), 'utf8').split('\r\n'); assert.match(holdings[0], /^\uFEFFHolding,Name,Group/); assert.match(holdings[1], /^INFY,/); assert.match(fs.readFileSync(path.join(folder, 'my-list.csv'), 'utf8'), /BANKNIFTY/);
  assert.ok(!fs.readdirSync(folder).some(name => name.endsWith('.part'))); assert.equal((await ask('/exports')).days[0].day, '2026-12-22');
});
test('a set-up moves to another PC, without the token, trades or anything harmful', async t => {
  const { app, ask } = await program(t), other = await program(t);
  await ask('/docs/layout/mine', { name: 'Mine', panels: [] }, 'PUT'); await ask('/docs/scan/s1', { name: 'Mine', rule: 'CHANGE > 3', universe: 'all', columns: ['PRICE'] }, 'PUT'); await ask('/alerts/a1', { scope: 'symbol', target: INFY, rule: 'PRICE > 5000', repeat: 'once' }, 'PUT'); await ask('/trades', { kind: 'buy', key: INFY, day: '2026-02-03', qty: 10, price: 1500, account: 'Secret account' });
  const file = await ask('/setup'), text = JSON.stringify(file); assert.ok(!text.includes('Secret account')); assert.ok(!text.includes('made-up-token'));
  const taken = await other.ask('/setup', { text }); assert.equal(taken.alerts, 1); assert.deepEqual(taken.left, []); assert.equal(other.app.store.doc('layout', 'mine').name, 'Mine'); assert.equal(other.app.alerts.list()[0].rule, 'PRICE > 5000');
  file.docs.push({ kind: 'scan', id: 'bad', value: { name: 'x', rule: 'constructor.constructor("return 1")()', columns: [] } }, { kind: 'engine', id: 'x', value: {} }, { kind: 'view', id: '../x', value: {} });
  const partly = await other.ask('/setup', { text: JSON.stringify(file) }); assert.equal(partly.left.length, 3); assert.equal(other.app.store.doc('scan', 'bad'), null);
  await assert.rejects(ask('/setup', { text: '{"format":"other"}' }), /not a set-up file/); assert.ok(app.store.doc('layout', 'mine'));
});
test('the source you put first is asked first', async t => {
  const asked = [], source = (id, provider) => ({ id, provider, label: id, load: async () => { asked.push(id); throw new Error('off'); } }), { createWorld } = await import('../server/sources/world.mjs');
  const { app } = await program(t); app.store.putDoc('settings', 'order', { rates: 'two', news: 'reader-b' });
  const world = createWorld({ store: app.store, clock: app.clock, health: app.health, describe: id => (id === 'rates' ? { sources: [source('one'), source('two')], asOf: () => 0, nextDue: () => 0 } : id === 'news:mint' ? { sources: [source('mint', 'reader-a'), source('mint-2', 'reader-b')], asOf: () => 0, nextDue: () => 0 } : null) });
  world.start(); for (let wait = 0; wait < 100 && asked.length < 4; wait += 1) await new Promise(resolve => setTimeout(resolve, 20)); world.stop();
  assert.ok(asked.indexOf('two') >= 0 && asked.indexOf('two') < asked.indexOf('one')); assert.ok(asked.indexOf('mint-2') < asked.indexOf('mint'));
});
