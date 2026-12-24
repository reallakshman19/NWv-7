import assert from 'node:assert/strict';
import test from 'node:test';
import { readShared } from '../../src/market-s/data/shared.js';
import { createNewer } from '../server/newer.mjs';
import { program } from './program.mjs';

test('shared lists, scans and layouts are added as copies, and own things stay', async t => {
  const { app, ask, calls } = await program(t); await app.funds.refreshAll();
  const { rows, page } = await ask('/shared'); assert.deepEqual(rows.map(row => [row.kind, row.name, row.have, Boolean(row.problem)]), [['stocks', 'Large companies', false, false], ['funds', 'To compare', false, false], ['scan', 'Strong and busy', false, false], ['scan', 'Broken', false, true], ['layout', 'Two charts', false, false]]);
  assert.deepEqual([rows[0].items, rows[0].missing, rows[4].panels], [['RELIANCE', 'INFY'], ['NOTLISTED'], ['chart', 'prices']]); assert.match(page, /\/edit\/main\/market\/shared\.txt$/); assert.equal(calls('raw.githubusercontent.com'), 1);
  const before = app.store.docs('list').map(list => JSON.stringify(list));
  for (const row of rows.filter(row => !row.problem)) assert.equal((await ask('/shared/add', { kind: row.kind, name: row.name })).name, row.name);
  for (const list of before) assert.ok(app.store.docs('list').some(own => JSON.stringify(own) === list));
  assert.deepEqual((await ask('/shared')).rows.map(row => row.have), [true, true, true, false, true]);
  const layout = app.store.docs('layout').find(own => own.name === 'Two charts'); assert.equal(layout.panels[1].w, 24); assert.equal(layout.panels[1].title, undefined); assert.equal(layout.panels[1].list, undefined); assert.equal(new Set(layout.panels.map(panel => panel.id)).size, 2);
  const scan = app.store.docs('scan').find(own => own.name === 'Strong and busy'); assert.equal(scan.universe, 'all'); assert.ok((await ask('/scan', scan)).looked > 100);
  await assert.rejects(ask('/shared/add', { kind: 'scan', name: 'Broken' })); await assert.rejects(ask('/shared/add', { kind: 'stocks', name: 'Gone' }), /no longer in the shared lists/);
});
test('the text to share has names and rules only, and reads back the same', async t => {
  const { app, ask } = await program(t); await app.funds.refreshAll();
  await ask('/trades', { kind: 'buy', key: 'NSE_EQ|INE009A01021', day: '2026-02-03', qty: 1234, price: 1500, account: 'Secret account' });
  await ask('/docs/list/a', { name: 'Mine ]\n[x', keys: ['NSE_EQ|INE009A01021', 'FUND|120716', 'FX|OMR/INR'] }, 'PUT');
  await ask('/docs/scan/b', { name: 'Rule', rule: 'CHANGE > 3\nand PRICE > 10', universe: 'list:a', columns: ['PRICE', 'YEAR'], sort: 'YEAR', screen: true, labels: { YEAR: 'One year' } }, 'PUT');
  await ask('/docs/layout/c', { name: 'Desk', panels: [{ id: 'notes-secret', type: 'notes', x: 0, y: 0, w: 6, h: 7, title: 'Secret title' }, { id: 'scan-1', type: 'scan', x: 6, y: 0, w: 6, h: 7, group: 'B', scan: 'gap-up', list: 'a' }] }, 'PUT');
  const { text, left } = await ask('/shared/text', { chosen: ['list|a', 'scan|b', 'layout|c', 'note|x', 'list|gone'] });
  assert.doesNotMatch(text, /ecret|1234|1500|list:a/); assert.equal(left.length, 5);
  const back = readShared(text); assert.deepEqual(back.stocks, [{ name: 'Mine x', items: ['INFY'] }]); assert.deepEqual(back.funds, [{ name: 'Mine x', items: ['120716'] }]);
  assert.equal(back.scans[0].value.rule, 'CHANGE > 3\nand PRICE > 10'); assert.equal(back.scans[0].value.screen, true); assert.deepEqual(back.layouts[0].value.panels[1], { type: 'scan', x: 6, y: 0, w: 6, h: 7, group: 'B', scan: 'gap-up' });
  assert.deepEqual(await ask('/shared/text', { chosen: [] }).then(made => made.text), '');
});
test('no file yet is an empty page, and a broken line to it is said', async t => {
  const { app, ask, market } = await program(t);
  market.fault.reply = url => (url.hostname === 'raw.githubusercontent.com' ? new Response('404: Not Found', { status: 404 }) : null); assert.deepEqual((await ask('/shared')).rows, []);
  market.fault.reply = url => (url.hostname === 'raw.githubusercontent.com' ? new Response('busy', { status: 503 }) : null); await assert.rejects(ask('/shared'), /answered 503/); assert.ok(app.health.list().find(row => row.id === 'shared').error);
});
test('the downloaded version says when a newer one is out, and a copy of the code never asks', async t => {
  const { app, ask } = await program(t); assert.equal(app.newer.packaged, false); assert.equal((await ask('/state')).newer, null); assert.ok(!app.jobs.list().some(job => job.id === 'newer'));
  const mine = { id: 'a'.repeat(16), built: '2026-12-20T00:00:00.000Z' }, reply = label => new Response(JSON.stringify(label)), store = app.store; let label = mine;
  const own = createNewer({ store, mine, fetchImpl: async address => { assert.match(address, /\/site\/market-desktop\.json$/); return reply(label); } });
  assert.equal(own.found(), null); assert.equal(await own.look(), 'This is the newest'); assert.equal(own.found(), null);
  label = { id: 'b'.repeat(16), built: '2026-12-23T00:00:00.000Z' }; await own.look(); assert.equal(own.found().built, label.built); assert.match(own.found().page, /^https:\/\/[\w.-]+\/common\/#\/market-b$/);
  assert.equal(createNewer({ store, mine: label }).found(), null, 'after the change it is quiet');
  label = { id: 'x', built: 'never' }; await assert.rejects(own.look(), /no version/); label = { id: 'c'.repeat(16), built: '2026-12-01T00:00:00.000Z' }; await own.look(); assert.equal(own.found(), null, 'an older one is no news');
});
