/**
 * Market_B in a real browser, against its real server and a made-up trading day.
 *   1. Every tab at three desktop sizes: figures, words, layout.
 *   2. The things a trader and an investor do: prices move, a symbol is found, a panel is moved and stays, a scan and
 *      an alert are made, the stream drops and returns, the program stops and returns, no token.
 * No outside site is contacted and every price is made up.
 * Run `npm run market:b:build` first. Options: --shots <folder>, --only <views|use|own|bare>, --serve.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createApi } from '../market-b/server/api.mjs';
import { createApp } from '../market-b/server/app.mjs';
import { createAuth, createTokenBox } from '../market-b/server/auth.mjs';
import { paths } from '../market-b/server/config.mjs';
import { createServer, listen } from '../market-b/server/server.mjs';
import { madeUpMarket, START } from '../market-b/test/madeUpMarket.mjs';
import { FLEXI, makePdf, PAYER, statementPages } from '../market-b/test/statementPdf.mjs';

const option = name => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : null; };
const SHOTS = option('shots'), ONLY = option('only'), SERVE = process.argv.includes('--serve');
const TOKEN = 'made-up-token-for-the-browser-check-0001', SITE = fileURLToPath(new URL('../market-b/dist', import.meta.url));
const VIEWS = ['tab=desk', 'tab=desk&item=trading', 'tab=desk&item=expiry-day', 'tab=desk&item=weekend', 'tab=desk&item=long-term', 'tab=day&sub=live', 'tab=day&sub=options', 'tab=day&sub=scanners', 'tab=day&sub=futures', 'tab=invest&sub=stock', 'tab=invest&sub=screener', 'tab=invest&sub=compare', 'tab=invest&sub=value', 'tab=funds&sub=all', 'tab=funds&sub=fund', 'tab=funds&sub=compare', 'tab=funds&sub=sip', 'tab=currency&sub=board', 'tab=currency&sub=converter', 'tab=currency&sub=economy', 'tab=portfolio&sub=holdings', 'tab=portfolio&sub=trades', 'tab=portfolio&sub=returns', 'tab=portfolio&sub=tax', 'tab=portfolio&sub=plan', 'tab=news&sub=feed', 'tab=news&sub=ipo', 'tab=news&sub=ipo&item=sample-d', 'tab=news&sub=results', 'tab=news&sub=events', 'tab=news&sub=flows', 'tab=alerts&sub=rules', 'tab=alerts&sub=history', 'tab=alerts&sub=channels', 'tab=data&sub=sources', 'tab=data&sub=jobs', 'tab=data&sub=gaps', 'tab=data&sub=export', 'tab=data&sub=shared', 'tab=data&sub=backup', 'tab=data&sub=settings'];
const SIZES = [['small', 1280, 800], ['usual', 1440, 900], ['wide', 1920, 1080]];
const BROKEN = /undefined|\bNaN\b|\[object|Invalid Date|\bnull\b|Infinity/;
const failures = [], notes = [];
const check = async (name, work) => { try { const note = await work(); notes.push(`ok  ${name}${note ? ': ' + note : ''}`); } catch (error) { failures.push(`${name}: ${error.message}`); } };
const until = async (work, what, ms = 8_000) => { const end = Date.now() + ms; for (;;) { if (await work()) return; if (Date.now() > end) throw new Error('waited too long for ' + what); await new Promise(resolve => setTimeout(resolve, 60)); } };

/** Something of everything a person can own, at made-up prices. */
function fillPortfolio(app) {
  const add = (kind, key, day, qty, price, more = {}) => app.portfolio.save({ kind, key, day, qty, price, charges: 0, account: 'Zerodha', ...more });
  add('buy', 'NSE_EQ|INE009A01021', '2024-06-03', 40, 1_400, { charges: 24 }); add('buy', 'NSE_EQ|INE009A01021', '2026-09-14', 20, 1_720, { account: 'Groww' }); add('sell', 'NSE_EQ|INE009A01021', '2026-06-10', 10, 1_650, { charges: 18 });
  add('buy', 'NSE_EQ|INE002A01018', '2025-12-29', 60, 1_260, { charges: null }); add('buy', 'NSE_EQ|INE467B01029', '2025-03-10', 5, 3_900);
  for (let month = 1; month <= 12; month += 1) add('sip', 'FUND|120716', `2026-${String(month).padStart(2, '0')}-05`, 60, 170 + month, { account: 'Funds' });
  add('buy', 'GOLD|22', '2025-01-15', 50, 7_100, { account: 'Gold' }); add('buy', 'CASH|OMR', '2026-02-02', 650, 233, { account: 'Bank' }); add('buy', 'OWN|Unlisted firm', '2026-05-04', 100, 250);
  app.store.putDoc('plan', 'targets', { shares: { Stocks: 40, 'Equity funds': 35, Gold: 20, Cash: 5 } }); app.portfolio.changed();
}

/** One running Market_B with its own empty folder. */
async function program({ token = true } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'market-b-page-')), places = paths(home), began = Date.now(), now = () => START + Date.now() - began;
  const market = madeUpMarket({ token: TOKEN, now }), tokens = createTokenBox({ folder: places.secrets, now }), log = [];
  if (token) tokens.save(TOKEN);
  const app = createApp({ paths: places, tokens, now, fetchImpl: market.fetchImpl, WebSocketImpl: market.WebSocketImpl, makeWorld: market.makeWorld, haste: 100, log: line => log.push(line) });
  let auth = null, server = null;
  const gate = Object.fromEntries(['hostOk', 'fromHere', 'signedIn', 'takeLaunchKey', 'cookie'].map(name => [name, (...all) => auth[name](...all)]));
  const open = async port => { server = createServer({ app, api: createApi(app), auth: gate, site: SITE, log: line => log.push(line) }); return listen(server, port); };
  const port = await open(0);
  auth = createAuth({ folder: places.secrets, port });
  await app.symbols.refresh();
  app.start();
  await app.runBoard(true);
  if (token) for (const id of ['holidays', 'flows', 'ipos', 'share-news']) await app.jobs.runNow(id);
  for (const id of ['nav', 'index-past', 'events']) await app.jobs.runNow(id);
  await app.history.warm(app.symbols.shares().map(row => row.key));
  app.scans.runSaved();
  const close = () => { server.close(); server.closeAllConnections(); };
  return { app, market, now, port, log, base: `http://127.0.0.1:${port}`, link: () => `http://127.0.0.1:${port}${auth.launchPath()}`, close, reopen: () => open(port), async stop() { close(); await app.stop(); fs.rmSync(home, { recursive: true, force: true }); } };
}
async function windowOn(browser, run, { width = 1440, height = 900 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'en-IN' });
  await context.clock.install({ time: run.now() });
  // The app around Market_B loads its own fonts and headlines. Nothing in this check goes out for them.
  const outside = [];
  await context.route(url => url.origin !== run.base, route => { outside.push(route.request().url()); return route.abort(); });
  const page = await context.newPage(), trouble = [];
  page.on('pageerror', error => trouble.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/ERR_|Application (startup|asset)|\/api\/settings/.test(message.text() + message.location().url)) trouble.push(`${message.text().slice(0, 300)} ${message.location().url}`); });
  // Each link works once, so windows take turns.
  await (run.turn = (run.turn ?? Promise.resolve()).then(() => page.goto(run.link())));
  await page.waitForSelector('[data-market-b]');
  const go = async address => { await page.goto(`${run.base}/#/market-b?${address}`); await page.waitForTimeout(150); };
  return { context, page, trouble, outside, go };
}
/** Filled, with nothing still being fetched. Eight seconds at the same words is stuck. "Getting the past of 16 funds" counts down and may take longer. */
async function settled(page) {
  const waiting = async () => (await page.locator('.mb').innerText()).match(/\b(Getting|Opening) (?!range)[^\n]*/)?.[0], most = Date.now() + 60_000;
  for (let at = await waiting(), since = Date.now(); at;) {
    if (Date.now() - since > 8_000) throw new Error('the page stayed at: ' + at);
    if (Date.now() > most) throw new Error('not filled after a minute: ' + at);
    await new Promise(resolve => setTimeout(resolve, 60));
    const next = await waiting(); if (next !== at) { at = next; since = Date.now(); }
  }
  await page.waitForTimeout(250);
}
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); } };

async function views(browser, run) {
  await Promise.all(SIZES.map(async ([size, width, height]) => {
    const { context, page, trouble, outside, go } = await windowOn(browser, run, { width, height });
    for (const view of VIEWS) await check(`${size} ${view}`, async () => {
      trouble.length = 0;
      await go(view); await settled(page);
      await shot(page, `${size}-${view.replace(/\w+=/g, '').replace(/&/g, '-')}`);
      const text = await page.locator('.mb').innerText();
      assert.ok(!BROKEN.test(text), 'broken words: ' + text.match(new RegExp('.{0,40}(?:' + BROKEN.source + ').{0,20}'))?.[0]);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(wide <= 1, `the page scrolls sideways by ${wide}px`);
      const small = await page.evaluate(() => [...document.querySelectorAll('.mb *')].filter(item => item.childNodes.length && [...item.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()) && item.getClientRects().length).map(item => Math.round(parseFloat(getComputedStyle(item).fontSize) * 10) / 10 + 'px').filter(font => !['12px', '14px', '18px', '28px'].includes(font)));
      const kept = await page.evaluate(() => [...document.querySelectorAll('.mb .mb-table')].filter(table => { const place = table.closest('.ms-box, .mb-panel, dialog'); return !place || place.querySelectorAll('[aria-label="Export this table"]').length < place.querySelectorAll('.mb-table').length; }).map(table => table.closest('.ms-box, .mb-panel, dialog')?.getAttribute('aria-label') ?? table.innerText.slice(0, 60)));
      assert.deepEqual(kept, [], 'tables without an export');
      assert.equal(small.length, 0, 'other text sizes: ' + [...new Set(small)]);
      assert.deepEqual(trouble, []);
    });
    await check(size + ' asks only the program on this PC for market data', () => assert.deepEqual(outside.filter(url => /upstox|nseindia|mfapi|frankfurter|gold-api|binance|coinbase/i.test(url)), []));
    await context.close();
  }));
}

/** What a trader does, in one window, against the running program. */
async function use(browser, run) {
  const { context, page, trouble, go } = await windowOn(browser, run), mb = page.locator('.mb'), app = run.app;
  const INFY = 'NSE_EQ|INE009A01021', RELIANCE = 'NSE_EQ|INE002A01018';
  const price = async name => Number((await page.locator('.mb-table tr', { hasText: name }).locator('td').nth(1).innerText()).replaceAll(',', ''));
  const step = (name, work) => check('use: ' + name, async () => { trouble.length = 0; const note = await work().catch(async error => { await shot(page, 'failed-' + name.slice(0, 30).replace(/\W+/g, '-')); throw new Error(`${error.message} ${trouble.join(' ')}`); }); assert.deepEqual(trouble, []); return note; });

  await step('prices move by themselves, and a new one is on screen within a second', async () => {
    await go('tab=day&sub=live'); await settled(page);
    const first = await price('BANKNIFTY'); await until(async () => await price('BANKNIFTY') !== first, 'a new price');
    const began = Date.now(); app.live.put('FX|OMR/INR', { ltp: 243.21, t: run.now() }, 'rates');
    await until(async () => await price('OMR/INR') === 243.21, 'the new rate'); const took = Date.now() - began;
    assert.ok(took < 1_000, `it took ${took} ms`); return `${took} ms`;
  });
  await step('the / key finds a share, and the choice is still there after a reload', async () => {
    await page.keyboard.press('/'); await page.keyboard.type('infos'); await until(() => page.locator('[role=option]', { hasText: 'INFY' }).first().isVisible(), 'the search result');
    await page.keyboard.press('Enter'); await until(async () => (await page.locator('.mb-symbol strong').innerText()) === 'INFY', 'the chart to follow');
    await until(async () => (await mb.innerText()).includes('about Infosys'), 'its news'); await until(() => page.locator('.mb-book tbody tr').first().isVisible(), 'its order book');
    await page.reload(); await until(async () => (await page.locator('.mb-symbol strong').innerText()) === 'INFY', 'the same share after a reload');
  });
  await step('the chart changes size, takes studies, a drawn line and a comparison', async () => {
    await settled(page);
    for (const size of ['1m', '3m', '15m', '1h', 'D', 'W', 'M', '5m']) { await page.locator('.mb-chart button', { hasText: new RegExp(`^${size}$`) }).click(); await until(() => page.locator('.mb-canvas canvas').first().isVisible(), size + ' bars'); await page.waitForTimeout(80); }
    await page.getByRole('button', { name: 'Indicators' }).click();
    for (const name of ['EMA 20', 'Bollinger bands', 'RSI', 'MACD']) await page.getByLabel(name, { exact: true }).check();
    await until(async () => /MACD/.test(await page.locator('.mb-reading').innerText()), 'the study names'); await shot(page, 'use-chart'); await page.getByRole('button', { name: 'Indicators' }).click();
    await page.getByRole('button', { name: 'Draw' }).click(); await page.locator('.mb-canvas').click({ position: { x: 200, y: 120 } });
    await until(async () => app.store.docs('view').some(view => view.prices?.length === 1), 'the line to be kept');
    await page.getByRole('button', { name: 'Remove my lines' }).click(); await until(async () => !app.store.docs('view').some(view => view.prices?.length), 'the line to go');
    await page.getByRole('button', { name: 'Compare' }).click(); await page.getByLabel('Compare with').fill('nifty'); await until(() => page.locator('.mb-chart [role=option]').first().isVisible(), 'a symbol to compare'); await page.keyboard.press('Enter');
    await until(() => page.getByRole('button', { name: /^Without / }).isVisible(), 'the comparison'); await shot(page, 'use-compare'); await page.getByRole('button', { name: /^Without / }).click();
  });
  await step('columns, a formula of my own and a colour stay with the list', async () => {
    await page.getByRole('button', { name: 'Columns' }).click(); await page.getByLabel('Add a column').selectOption('RSI');
    await page.getByLabel('Formula').fill('constructor.constructor("return 1")()'); assert.equal(await page.getByRole('button', { name: 'Add the column' }).isDisabled(), true, 'a harmful formula must be refused');
    await page.getByLabel('Formula').fill('(PRICE / SMA200 - 1) * 100'); await page.getByLabel('Name', { exact: true }).fill('Over 200d'); await shot(page, 'use-columns'); await page.getByRole('button', { name: 'Add the column' }).click(); await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Colours' }).click(); await page.getByRole('button', { name: '+ Add a colour' }).click(); await page.getByRole('button', { name: 'Write it yourself' }).click(); await page.locator('dialog textarea').fill('CHANGE > -100'); await shot(page, 'use-colours'); await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.waitForTimeout(200); await page.reload(); await settled(page);
    assert.match(await page.locator('.mb-table thead').first().innerText(), /RSI[\s\S]*Over 200d/); assert.ok(await page.locator('.mb-table tr[data-tone=good]').count() > 3);
  });
  await step('a panel is moved, added, copied and undone, and the layout is kept', async () => {
    await go('tab=desk&item=trading'); await settled(page); await page.getByRole('button', { name: 'Customize' }).click();
    const panels = () => page.locator('.mb-panel').count(), kept = () => app.store.doc('layout', 'trading')?.panels ?? [], start = await panels();
    await page.getByLabel('Add a panel').selectOption('notes'); await until(async () => await panels() === start + 1, 'the new panel');
    await page.getByRole('button', { name: 'Undo' }).click(); await until(async () => await panels() === start, 'the undo');
    const head = await page.getByRole('region', { name: 'Order book' }).locator('header h2').boundingBox();
    await page.mouse.move(head.x + 5, head.y + 5); await page.mouse.down(); await page.mouse.move(head.x - 300, head.y + 260, { steps: 12 }); await page.mouse.up();
    await until(() => kept().some(panel => panel.type === 'book' && (panel.x !== 18 || panel.y !== 0)), 'the panel to land'); const place = kept().find(panel => panel.type === 'book'); await shot(page, 'use-customize');
    await page.reload(); await settled(page); assert.deepEqual([kept().find(panel => panel.type === 'book').x, kept().find(panel => panel.type === 'book').y], [place.x, place.y]);
    await page.getByRole('button', { name: 'Customize' }).click(); await page.getByRole('button', { name: 'Keep as a new layout' }).click(); await page.getByLabel('Name').fill('My screen'); await page.getByRole('button', { name: 'Keep it' }).click();
    await until(async () => (await page.locator('.mb-bar select').first().locator('option:checked').innerText()) === 'My screen', 'the new layout to open');
  });
  await step('a panel in its own window follows the same symbol', async () => {
    const layout = app.store.docs('layout').find(item => item.name === 'My screen'), panel = layout.panels.find(item => item.type === 'day');
    const second = await context.newPage(); await second.goto(`${run.base}/#/market-b?tab=desk&item=${layout.id}&panel=${panel.id}`); await until(() => second.locator('.mb-single .mb-facts').isVisible(), 'the second window');
    const shown = () => second.locator('.mb-facts dd').first().innerText(), before = await shown();
    await page.locator('.mb-table .mb-link', { hasText: 'RELIANCE' }).click(); await until(async () => await shown() !== before, 'the second window to follow'); await second.close();
    await until(() => app.store.doc('settings', 'groups')?.A === RELIANCE, 'the choice to be kept');
  });
  await step('a scan is copied, changed, kept, and its hits go to a list', async () => {
    await go('tab=day&sub=scanners'); await settled(page); await shot(page, 'use-scanners');
    await page.locator('.mb-list button', { hasText: 'Near day high' }).click(); await page.getByLabel('Value').first().selectOption('CHANGE'); await page.getByLabel('Comparison').first().selectOption('>');
    await page.getByRole('button', { name: 'Keep my own copy' }).click(); await until(() => page.locator('.mb-list button', { hasText: 'Near day high, mine' }).isVisible(), 'the copy');
    await page.getByRole('button', { name: 'Write it yourself' }).click(); await page.getByLabel('Scan rule').last().fill('CHANGE >'); await until(() => page.getByText('The rule stops too early').isVisible(), 'the reason'); assert.equal(await page.getByRole('button', { name: 'Keep changes' }).isDisabled(), true);
    await page.getByLabel('Scan rule').last().fill('CHANGE > 0.2 and PRICE > 50'); await page.getByRole('button', { name: 'Keep changes' }).click(); await until(() => app.store.docs('scan').some(scan => scan.rule === 'CHANGE > 0.2 and PRICE > 50'), 'the changed rule'); await settled(page);
    const before = app.store.doc('list', 'my-list').keys.length; await page.getByLabel('Send to a list').selectOption('my-list'); await until(() => app.store.doc('list', 'my-list').keys.length > before, 'the list to grow'); await shot(page, 'use-scan-mine');
  });
  await step('a scan is tested on past prices, and conditions without a past are left out and named', async () => {
    const text = () => page.locator('.mb').innerText(), box = page.getByRole('region', { name: 'Test on past prices' }); await go('tab=day&sub=scanners'); await settled(page); await page.locator('.mb-list button', { hasText: 'Volume burst' }).click(); await page.getByRole('button', { name: 'Test on past prices' }).click();
    await until(async () => /the test leaves them out: /.test(await box.innerText()), 'what is left out'); await page.getByRole('button', { name: 'Write it yourself' }).click(); await page.getByLabel('Scan rule').last().fill('VWAP > 10'); await until(async () => /can't be tested/.test(await box.innerText()), 'the refusal');
    await page.getByLabel('Scan rule').last().fill('CHANGE > 0.5'); await box.getByRole('button', { name: '3Y', exact: true }).click(); await box.getByLabel('Sell after').fill('5'); await box.getByLabel('Only shares that trade at least').fill('0');
    for (const { key } of app.symbols.shares().slice(0, 25)) await app.history.fillDays(key);
    await until(() => app.store.doc('view', 'past-test')?.least === '0', 'the settings to be kept'); await box.getByRole('button', { name: 'Test it' }).click(); await until(async () => /would have become Rs [\d,]+/.test(await box.innerText()), 'the result', 20_000);
    assert.match(await text(), /Finished trades\s+[\d,]+, \d+% won/); assert.match(await text(), /Read this with care/); assert.ok(await box.locator('canvas').count()); assert.ok(!BROKEN.test(await text())); await shot(page, 'use-past-test');
  });
  await step('an alert made on the page fires once, with a message, and is in the history', async () => {
    await go('tab=alerts&sub=rules'); await page.getByRole('button', { name: '+ New alert' }).click(); await page.getByRole('button', { name: 'Choose another' }).click(); await page.getByRole('dialog').getByRole('combobox', { name: 'Find a symbol' }).fill('infy');
    await until(() => page.locator('dialog [role=option]', { hasText: 'INFY' }).first().isVisible(), 'INFY'); await page.keyboard.press('Enter');
    await page.getByLabel('Compared with, written').fill('5000'); await page.getByLabel('Name', { exact: true }).fill('INFY over 5,000'); await shot(page, 'use-alert-form'); await page.getByRole('button', { name: 'Add the alert' }).click();
    await until(() => app.alerts.list().length === 1, 'the alert to be kept');
    // The stream pulls the price back at any moment, so it is pushed until it lands.
    const push = value => app.live.put(INFY, { ltp: value, t: run.now() + 60_000 }, 'stream');
    push(4990); await page.waitForTimeout(400); await until(() => { push(5010); return page.locator('.mb-toasts', { hasText: 'INFY over 5,000' }).isVisible(); }, 'the message'); await shot(page, 'use-alert');
    push(4990); await page.waitForTimeout(400); push(5020); await page.waitForTimeout(500);
    await go('tab=alerts&sub=history'); await settled(page); assert.equal(await page.locator('.mb-table tbody tr').count(), 1);
  });
  await step('phone alerts are off at first, then show a topic name, send a test, and carry the next alert', async () => {
    const sent = run.market.phone, text = () => page.locator('.mb').innerText(); assert.equal(sent.length, 0);
    await go('tab=alerts&sub=channels'); await settled(page); await page.getByRole('button', { name: 'Turn on phone alerts' }).click(); await until(() => page.locator('.mb-topic code').isVisible(), 'the name');
    const topic = await page.locator('.mb-topic code').innerText(); assert.equal(topic, app.phone.status().topic); await page.getByRole('button', { name: 'Send a test' }).click(); await until(async () => /Sent\. It should be on your phone/.test(await text()), 'the note'); assert.deepEqual([sent[0].topic, sent[0].title], [topic, 'Test']); await shot(page, 'use-phone');
    app.alerts.save('phone', { scope: 'symbol', target: INFY, rule: 'PRICE > 5000', repeat: 'once', name: 'To the phone' }); const push = value => app.live.put(INFY, { ltp: value, t: run.now() + 60_000 }, 'stream');
    push(4990); await page.waitForTimeout(300); await until(() => { push(5010); return sent.some(item => item.title === 'To the phone'); }, 'the message on the phone'); await until(async () => /2 of 200/.test(await text()), 'the count');
    await page.getByLabel('Only say that an alert fired').click(); await until(() => app.phone.status().brief, 'the short form'); await page.getByRole('button', { name: 'New topic name' }).click(); await until(async () => (await page.locator('.mb-topic code').innerText()) !== topic, 'another name');
    await go('tab=alerts&sub=rules'); await page.getByRole('button', { name: '+ New alert' }).click(); await until(() => page.getByLabel('Send it to my phone').isVisible(), 'the choice'); await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    await go('tab=alerts&sub=channels'); await page.getByRole('button', { name: 'Turn off' }).click(); await until(() => page.getByRole('button', { name: 'Turn on phone alerts' }).isVisible(), 'it to be off'); app.alerts.remove('phone');
  });
  await step('the option chain shows an earlier moment, fewer columns, and exports what it shows', async () => {
    await go('tab=day&sub=options'); await settled(page); await page.getByLabel('Strikes').selectOption('5'); assert.equal(await page.locator('.mb-chain tbody tr').count(), 11);
    await page.waitForTimeout(2_100); await page.reload(); await settled(page);
    const time = page.locator('.mb-bar label', { hasText: 'Time' }).locator('select'); await until(async () => await time.locator('option').count() > 1, 'an earlier moment'); await time.selectOption({ index: 1 }); await settled(page); await shot(page, 'use-options-earlier'); await time.selectOption({ index: 0 }); await settled(page);
    const download = page.waitForEvent('download'); await page.getByLabel('Export this table').selectOption('csv'); const file = fs.readFileSync(await (await download).path(), 'utf8');
    assert.equal(file.trim().split(/\r?\n/).length, 42); assert.match(file, /^\uFEFF?"?Call OI/); 
    await page.getByLabel('Expiry').selectOption({ index: 1 }); await settled(page); await page.getByRole('button', { name: 'Compare with the day before' }).click(); await until(async () => /21 Dec/.test(await page.locator('.mb-line').innerText()), 'the day before');
  });
  await step('a dropped stream comes back by itself', async () => {
    await go('tab=day&sub=live'); run.market.dropStream(); await until(async () => /Reconnecting to Upstox/.test(await mb.innerText()), 'the notice'); await until(async () => /LIVE/.test(await mb.innerText()), 'the stream to return', 12_000);
  });
  await step('the page waits when the program stops, and goes on when it is back', async () => {
    run.close(); await until(async () => /Market\(Desktop\) stopped/.test(await mb.innerText()), 'the notice'); await run.reopen(); await until(async () => /LIVE/.test(await mb.innerText()), 'the line to return', 15_000);
    const first = await price('BANKNIFTY'); await until(async () => await price('BANKNIFTY') !== first, 'prices to move again');
  });
  await step('a tab that was never opened opens while the program is stopped, and one whose file is missing waits for it', async () => {
    const other = await windowOn(browser, run), words = () => other.page.locator('.mb').innerText(), press = name => other.page.locator('.ms-tabs a', { hasText: name }).click(); let cut = true;
    await other.context.route(/\/assets\/Funds-/, route => (cut ? route.abort() : route.fallback())); await other.page.waitForResponse(/\/assets\/Data-/); await other.page.waitForTimeout(200);
    run.close(); await until(async () => /Market\(Desktop\) stopped/.test(await words()), 'the notice');
    await press('Invest'); await until(async () => /Screener/.test(await words()) && !/Opening |encountered an error|opens by itself/.test(await words()), 'Invest to open');
    await press('Funds'); await until(async () => /Funds opens by itself once Market\(Desktop\) is back\./.test(await words()), 'the words'); await shot(other.page, 'tab-waits');
    cut = false; await run.reopen(); await until(async () => /All funds/.test(await words()) && !/opens by itself|encountered an error/.test(await words()), 'Funds to open by itself', 20_000);
    await other.context.close(); await until(async () => /LIVE/.test(await mb.innerText()), 'the line to return', 15_000);
  });
  await step('a backup is made and restored', async () => {
    await go('tab=data&sub=backup'); await settled(page); await page.getByRole('button', { name: 'Back up now' }).click(); const mine = page.locator('.mb-table tr', { hasText: /-\d{4}\.sqlite/ }).first().getByRole('button', { name: 'Restore' }); await until(() => mine.isVisible(), 'the copy');
    app.store.dropDoc('layout', 'trading'); await mine.click(); await page.getByRole('button', { name: 'Yes, restore' }).click(); await until(() => app.store.doc('layout', 'trading') !== null, 'the restored layout');
  });
  await step('the light theme is readable', async () => {
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); for (const view of ['tab=desk&item=trading', 'tab=day&sub=options', 'tab=day&sub=scanners']) { await go(view); await settled(page); await shot(page, 'light-' + view.replace(/\w+=/g, '').replace(/&/g, '-')); }
  });
  await context.close();
}
/** What a long-term investor does. */
async function own(browser, run) {
  const { context, page, trouble, go } = await windowOn(browser, run), mb = page.locator('.mb'), app = run.app, words = () => mb.innerText(), dialog = page.getByRole('dialog');
  const step = (name, work) => check('own: ' + name, async () => { trouble.length = 0; const note = await work(); assert.deepEqual(trouble, []); return note; });
  const button = (name, exact = true) => page.getByRole('button', { name, exact });

  await step('a share is found, its case is kept, and the price to buy at becomes an alert', async () => {
    await go('tab=invest&sub=stock'); await settled(page); await page.getByRole('combobox', { name: 'Find a share' }).fill('tcs'); await until(() => page.locator('[role=option]', { hasText: 'TCS' }).first().isVisible(), 'TCS'); await page.keyboard.press('Enter');
    await until(async () => (await page.locator('.mb-symbol strong').innerText()) === 'TCS', 'its page'); await settled(page);
    await page.getByLabel(/^Why I own it/).fill('Sells samples well'); await page.getByLabel('Buy below').fill('3000'); await page.getByLabel('Look again on').fill('2027-01-15');
    await until(async () => { await page.getByLabel('Look again on').blur(); return app.store.docs('note').some(note => note.text === 'Sells samples well' && note.buyBelow === '3000' && note.review === '2027-01-15'); }, 'the case to be kept');
    await button('Quarters').click(); await until(async () => /Against the quarter before/i.test(await words()), 'the quarters');
    await button('Alert me at that price').click(); await until(() => dialog.isVisible(), 'the alert form'); await until(async () => /TCS/.test(await dialog.innerText()), 'the name in it'); await button('Add the alert').click(); await until(() => app.alerts.list().some(rule => rule.rule === 'PRICE < 3000'), 'the alert');
  });
  await step('a comparison keeps what was added, and says how closely things move', async () => {
    await go('tab=invest&sub=stock'); await settled(page); await page.locator('.mb-bar').getByRole('button', { name: 'Compare' }).click(); await until(async () => /How closely they move/.test(await words()), 'the comparison');
    await button('+ Add, up to 10').click(); await page.getByRole('combobox', { name: 'Add to the comparison' }).fill('usd inr'); await until(() => page.locator('.ms-box [role=option]').first().isVisible(), 'a pair'); await page.keyboard.press('Enter'); await until(async () => await button('Remove USD/INR').count() === 1, 'the pair in the table'); await settled(page); await shot(page, 'own-compare');
    await button('1Y').click(); await page.reload(); await settled(page); assert.equal(await button('1Y').getAttribute('aria-pressed'), 'true'); await button('Remove USD/INR').click(); await until(async () => await button('Remove USD/INR').count() === 0, 'the pair to go');
  });
  await step('a screen gets a score of my own, and stays apart from the scans', async () => {
    await go('tab=invest&sub=screener'); await settled(page); await button('Steady growth', false).click(); await button('Columns and my score').click(); await page.getByLabel('Formula').fill('round(ROCE + PROFIT_3Y)'); await dialog.getByLabel('Name', { exact: true }).fill('Mine'); await button('Add the column').click(); await button('Close').click();
    await button('Keep my own copy').click(); await until(() => app.store.docs('scan').some(scan => scan.screen && scan.labels['round(ROCE + PROFIT_3Y)'] === 'Mine'), 'the screen'); await until(async () => /Mine/.test(await page.locator('.mb-table thead').innerText()), 'my own score in the table'); await settled(page); await shot(page, 'own-screen');
    await go('tab=day&sub=scanners'); await settled(page); assert.ok(!/Steady growth/.test(await words())); 
  });
  await step('funds are narrowed, opened, compared and planned for', async () => {
    await go('tab=funds&sub=all'); await settled(page); await page.getByLabel('Only funds with').selectOption('year3'); await page.getByLabel(/^of at least/).fill('10'); const fewer = await page.locator('.mb-table tbody tr').count(); assert.ok(fewer > 0 && fewer < 24, 'funds left: ' + fewer);
    await page.getByLabel('Kind').selectOption('Small cap').catch(() => {}); await page.getByLabel('Group').selectOption('Debt'); await settled(page); await page.getByLabel('Group').selectOption('Equity'); await page.getByLabel('Kind').selectOption('Flexi cap'); await settled(page);
    await page.locator('.mb-table tbody tr').first().click(); await until(async () => /Rolling returns/.test(await words()), 'the fund'); await settled(page); const note = page.getByRole('textbox', { name: 'My note' }); await note.fill('Index funds are cheaper'); await note.blur(); await until(() => app.store.docs('note').some(note => note.text === 'Index funds are cheaper'), 'the note');
    await button('Compare with a NIFTY 50 fund').click(); await until(async () => /Everything starts at 100/.test(await words()), 'the comparison'); await settled(page); await shot(page, 'own-funds-compare'); await page.goBack(); await settled(page);
    await button('Plan a SIP').click(); await until(() => dialog.isVisible(), 'the goal form'); await dialog.getByLabel('Goal', { exact: true }).fill('House'); await shot(page, 'own-goal-form'); await button('Keep the goal').click(); await until(() => app.store.docs('goal').length === 1, 'the goal'); await settled(page); assert.match(await words(), /Short by|Yes/); await shot(page, 'own-goal');
  });
  await step('a tradebook is looked at first, then taken in, and taken back', async () => {
    const file = path.join(os.tmpdir(), `tradebook-${process.pid}.csv`); fs.writeFileSync(file, 'symbol,isin,trade_date,exchange,segment,trade_type,quantity,price\nINFY,INE009A01021,2024-06-03,NSE,EQ,buy,40,1400\nINFY,INE009A01021,2026-06-10,NSE,EQ,sell,10,1650\nTCS,INE467B01029,2025-03-10,NSE,EQ,buy,5,3900\nNOTHING,,2025-03-10,NSE,EQ,buy,5,10\nTCS,INE467B01029,someday,NSE,EQ,buy,5,3900\n');
    await go('tab=portfolio&sub=holdings'); await settled(page); await page.locator('.mb-bar').getByRole('button', { name: 'Import' }).click(); await page.getByLabel('File to import').setInputFiles(file); await until(async () => /a table of trades/.test(await dialog.innerText()), 'the preview'); const seen = await dialog.innerText(); fs.rmSync(file);
    assert.match(seen, /4 rows/); assert.match(seen, /No source knows NOTHING/); assert.match(seen, /1 line left out/); assert.equal(app.portfolio.trades().length, 0, 'nothing is kept before the button'); await shot(page, 'own-import');
    await button('Add 4 rows').click(); await until(async () => /Biggest holding/i.test(await words()), 'the holdings'); await settled(page); assert.equal(app.portfolio.trades().length, 4); assert.match(await words(), /INFY/); await shot(page, 'own-holdings');
    await page.locator('.mb-table .mb-link', { hasText: 'NOTHING' }).click(); await dialog.getByRole('combobox', { name: 'Find what this is' }).fill('reliance'); await until(() => page.locator('dialog [role=option]', { hasText: 'RELIANCE' }).first().isVisible(), 'the share'); await page.keyboard.press('Enter'); await until(() => app.portfolio.trades().some(row => row.symbol === 'RELIANCE'), 'the new name');
    await go('tab=portfolio&sub=trades'); await settled(page); await button('Take back').click(); await button('Yes').click(); await until(() => app.portfolio.trades().length === 0, 'the rows to go');
  });
  await step('trades are added by hand, a sale is tried, and money is spread over a target', async () => {
    await go('tab=portfolio&sub=trades'); await settled(page); const add = async (find, day, qty, price) => { await button('+ Add a trade').click(); await dialog.getByRole('combobox', { name: 'Find what you traded' }).fill(find); await until(() => page.locator('dialog [role=option]').first().isVisible(), find); await page.keyboard.press('Enter'); await dialog.getByLabel('Date', { exact: true }).fill(day); await dialog.getByLabel('Quantity', { exact: true }).fill(qty); await dialog.getByLabel(/^Price for each/).fill(price); };
    await add('infy', '2026-02-10', '10', '1500'); await shot(page, 'own-trade-form'); await button('Add', true).click(); await until(() => app.portfolio.trades().length === 1, 'the first trade'); await until(async () => !(await dialog.isVisible()), 'the form to close');
    await add('nifty 50', '2025-08-04', '100', '150'); await button('Add', true).click(); await until(() => app.portfolio.trades().length === 2, 'the second trade'); await until(async () => !(await dialog.isVisible()), 'the form to close');
    await button('+ Add a trade').click(); await dialog.getByLabel('What happened').selectOption('sell'); await dialog.getByRole('combobox', { name: 'Find what you traded' }).fill('infy'); await until(() => page.locator('dialog [role=option]').first().isVisible(), 'INFY'); await page.keyboard.press('Enter'); await dialog.getByLabel('Quantity', { exact: true }).fill('99'); await dialog.getByLabel(/^Price for each/).fill('1700'); await button('Add', true).click(); await until(async () => /only 10 were held/.test(await dialog.innerText()), 'the reason'); trouble.splice(0, trouble.length, ...trouble.filter(text => !/\b400\b.*\/trades$/.test(text))); await button('Close').click();
    await go('tab=portfolio&sub=tax'); await settled(page); await page.getByLabel('Holding to sell').selectOption({ label: 'INFY' }); await button('Work it out').click(); await until(async () => /More tax this year/i.test(await words()), 'the answer'); assert.match(await words(), /If you wait until 11 Feb 2027/); await shot(page, 'own-tax');
    await go('tab=portfolio&sub=plan'); await settled(page); await page.getByLabel(/^Target for Stocks/).fill('60'); await page.getByLabel(/^Target for Equity funds/).fill('30'); assert.equal(await button('Keep these targets').isDisabled(), true, 'targets have to make 100%'); await page.getByLabel(/^Target for Equity funds/).fill('40'); await button('Keep these targets').click(); await until(() => app.store.doc('plan', 'targets')?.shares?.Stocks === 60, 'the targets');
    await page.getByLabel(/^New money/).fill('10000'); await until(async () => /Buy [\d,]+/.test(await words()), 'the split'); assert.ok(!/Sell [\d,]+/.test(await words())); await shot(page, 'own-plan');
  });
  await step('news is searched, and the words become an alert', async () => {
    await go('tab=news&sub=feed'); await settled(page); await button('Mine').click(); await until(async () => /INFY/.test(await words()), 'stories on my shares'); await page.getByLabel('Search the news').fill('infosys'); await button('Alert me on these words').click(); await until(() => dialog.isVisible(), 'the form'); await button('Add the alert').click(); await until(() => app.alerts.list().some(rule => rule.scope === 'news' && rule.target === 'infosys'), 'the alert');
    await go('tab=news&sub=ipo'); await settled(page); await page.locator('.mb-link', { hasText: 'Sample Issue A' }).click(); await until(async () => /One lot/i.test(await dialog.innerText()), 'the issue'); await button('Alert me on the last day').click(); await button('Add the alert').click(); await until(() => app.alerts.list().some(rule => rule.scope === 'ipo' && rule.target === 'sample-a'), 'the alert');
  });
  await step('rows, a key of my own and the speed are kept', async () => {
    await go('tab=data&sub=settings'); await settled(page); await page.getByLabel('Rows').selectOption('tight'); await until(() => page.locator('.mb[data-tight]').count(), 'tight rows');
    await page.getByLabel('Letter', { exact: true }).fill('g'); await page.getByLabel('Page it opens').selectOption({ label: 'Portfolio: Tax' }); await button('Add the key').click(); await page.getByLabel('All prices for scans').selectOption('5'); await until(() => app.store.doc('settings', 'speed')?.scans === 5 && app.store.doc('settings', 'keys')?.own.length === 1, 'the settings');
    await page.locator('label', { hasText: /^Currency/ }).locator('select').selectOption('er-api'); await until(() => app.store.doc('settings', 'order')?.rates === 'er-api', 'the order'); await shot(page, 'own-settings');
    await go('tab=desk'); await settled(page); await page.locator('h1').click(); await page.keyboard.press('g'); await until(() => /tab=portfolio&sub=tax/.test(page.url()), 'the page behind the key'); await page.keyboard.press('?'); await until(async () => /Portfolio > Tax/.test(await dialog.innerText()), 'the key in the list'); await page.keyboard.press('Escape');
    await go('tab=data&sub=settings'); await settled(page); await page.getByLabel('Rows').selectOption('usual'); await until(async () => !await page.locator('.mb[data-tight]').count(), 'usual rows');
  });
  await step('tables go to files, and my set-up moves over in one file', async () => {
    await go('tab=data&sub=export'); await settled(page); await page.getByLabel('Holdings', { exact: true }).check(); await page.getByLabel('Trades', { exact: true }).check(); await until(() => app.exports.settings().tables.length === 2, 'the choice'); await button('Write them now').click();
    await until(() => app.exports.days()[0]?.files === 2, 'two files'); await until(async () => /Written: 2 files/.test(await words()), 'the message'); const place = path.join(app.paths.exports, app.exports.days()[0].day); assert.match(fs.readFileSync(path.join(place, 'holdings.csv'), 'utf8'), /INFY/); await shot(page, 'own-export');
    const [saved] = await Promise.all([page.waitForEvent('download'), button('Save it').click()]), file = await saved.path(), text = fs.readFileSync(file, 'utf8'); assert.ok(!text.includes(TOKEN)); assert.ok(!/"kind":\s*"holding"|"account"/.test(text)); app.store.dropDoc('settings', 'keys');
    await page.getByLabel('Load one').setInputFiles({ name: 'setup.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await until(() => app.store.doc('settings', 'keys')?.own[0]?.key === 'g', 'the key to come back'); await page.getByLabel('Load one').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') }); await until(async () => /not a set-up file/.test(await words()), 'the refusal'); trouble.splice(0, trouble.length, ...trouble.filter(line => !/400 .*\/setup$/.test(line)));
  });
  await step('a shared list becomes my copy, and my own lists become text to share', async () => {
    await go('tab=data&sub=shared'); await settled(page); const row = name => page.locator('tr', { hasText: name }); await until(() => row('Large companies').count(), 'the shared lists'); assert.match(await row('Large companies').innerText(), /RELIANCE, INFY\. Not known here: NOTLISTED/); await shot(page, 'own-shared');
    assert.ok(await row('Broken').getByRole('button').isDisabled()); await row('Large companies').getByRole('button', { name: 'Add a copy' }).click(); await until(async () => /You have it/.test(await row('Large companies').innerText()), 'the copy'); assert.ok(app.store.docs('list').some(list => list.name === 'Large companies' && list.keys.length === 2)); assert.ok(app.store.doc('list', 'my-list'), 'my own list stays');
    await row('Two charts').getByRole('button', { name: 'Add a copy' }).click(); await until(() => app.store.docs('layout').some(layout => layout.name === 'Two charts'), 'the layout');
    await page.getByLabel('Large companies', { exact: true }).check(); await button('Show the text').click(); await until(async () => /\[Stocks: Large companies\]\nRELIANCE, INFY/.test(await page.getByLabel('Text to share').inputValue()), 'the text'); await shot(page, 'own-share-text');
  });
  await step('a disk that runs full is said at the top, and the old file can be brought in from the backup page', async () => {
    let room = { free: 80 * 1024 * 1024, full: false }; await page.route('**/api/mb/v1/state', async route => { const reply = await route.fetch(), json = await reply.json(); return route.fulfill({ response: reply, json: { ...json, room } }); });
    await go('tab=data&sub=backup'); await page.reload(); await until(async () => /Only 80 MB left on the disk/.test(await words()), 'the warning'); room = { free: 0, full: true }; await page.reload(); await until(async () => /The disk is full, so nothing new is kept/.test(await words()), 'the notice'); await shot(page, 'own-full-disk'); await page.unroute('**/api/mb/v1/state');
    await page.reload(); await settled(page); assert.ok(!/disk is full|left on the disk/.test(await words())); await button('Import from Settings > Market records').click(); await until(() => dialog.isVisible(), 'the import form');
  });
  await step('a mutual fund statement is opened in the page with its password, checked and taken in', async () => {
    const pdf = makePdf(statementPages([FLEXI, PAYER]), 'Secret-word-7'), said = []; const note = request => said.push(request.url() + ' ' + (request.postData() ?? '')); page.on('request', note); await app.funds.refreshAll();
    await go('tab=portfolio&sub=trades'); await settled(page); await page.getByRole('button', { name: /^Import( a file)?$/ }).click(); await dialog.getByText('How to get all your mutual funds in one file').click(); await shot(page, 'own-statement-help'); await dialog.getByLabel('File to import').setInputFiles({ name: 'cas.pdf', mimeType: 'application/pdf', buffer: pdf });
    await until(async () => /This file has a password/.test(await dialog.innerText()), 'the question'); await dialog.getByLabel('Password of the file').fill('nonsense'); await dialog.getByRole('button', { name: 'Open it' }).click(); await until(async () => /does not open this file/.test(await dialog.innerText()), 'the refusal');
    await dialog.getByLabel('Password of the file').fill('Secret-word-7'); await dialog.getByRole('button', { name: 'Open it' }).click(); await until(async () => /was checked and adds up/.test(await dialog.innerText()), 'the check'); assert.match(await dialog.innerText(), /2 funds in 1 folio/); assert.match(await dialog.innerText(), /1 transaction that the fund house reversed/); assert.ok(!BROKEN.test(await dialog.innerText())); await shot(page, 'own-statement');
    const before = app.portfolio.trades().length; await dialog.getByRole('button', { name: 'Add 7 rows' }).click(); await until(() => app.portfolio.trades().length === before + 7, 'the rows'); page.off('request', note);
    assert.ok(said.some(text => text.includes('INF123A01AB7'))); for (const secret of ['Secret-word-7', 'nonsense', 'ABCDE1234F', 'someone@example', 'Someone Invented']) assert.ok(!said.some(text => text.includes(secret)), secret + ' left the page');
  });
  await step('a bank transfer is set against the rate of its day', async () => {
    await go('tab=currency&sub=converter'); await settled(page); await page.getByLabel('Amount', { exact: true }).fill('250'); await until(async () => /59,4\d\d/.test(await page.locator('.ms-big').innerText()), 'the sum');
    await page.getByLabel('On', { exact: true }).fill('2015-06-15'); await until(async () => /15 Jun 2015/.test(await words()), 'an old rate');
    await button('+ Add a transfer').click(); await dialog.getByLabel('Through').fill('My bank'); await dialog.getByLabel('Amount sent').fill('100'); await dialog.getByLabel('Fee on top').fill('2'); await dialog.getByLabel('Amount received').fill('23500'); await button('Keep it').click(); await until(async () => /My bank/.test(await words()), 'the transfer'); await until(async () => /\d INR\s+[\d.]+%/.test(await words()), 'its cost'); await shot(page, 'own-transfer');
  });
  await context.close();
}
/** A first start, before there is a token: prices come from NSE's feed, a few minutes late. */
async function bare(browser, run) {
  const { context, page, trouble, go } = await windowOn(browser, run), mb = page.locator('.mb');
  await check('without a token the page has prices, says how late they are, and doesn\'t nag', async () => {
    await settled(page); assert.match(await page.locator('.mb-state').innerText(), /^NSE open until 15:30 IST\. Prices are a few minutes late/); await until(async () => /BANKNIFTY\s+[\d,.]+/.test(await mb.innerText()), 'prices'); await shot(page, 'bare-desk');
    for (const view of VIEWS) { await go(view); await until(async () => !/\bGetting /.test(await mb.innerText()), view); assert.ok(!BROKEN.test(await mb.innerText()), view); await shot(page, 'bare-' + view.replace(/\w+=/g, '').replace(/&/g, '-')); }
    assert.deepEqual(trouble.filter(text => !/\/options\/|\/ipos\/sample-d$/.test(text)), []);
  });
  await check('a wrong token is refused, the right one starts live prices, and the page never gets it back', async () => {
    await go('tab=data&sub=settings'); await page.getByLabel('Analytics Token').fill('wrong-token-wrong-token-0000'); await page.getByRole('button', { name: 'Check and keep' }).click(); await until(async () => /refused that token/.test(await mb.innerText()), 'the refusal');
    await page.getByLabel('Analytics Token').fill(TOKEN); await page.getByRole('button', { name: 'Check and keep' }).click(); await until(async () => /LIVE/.test(await mb.innerText()), 'live prices', 12_000);
    assert.equal(await page.getByLabel('Analytics Token').inputValue(), ''); assert.ok(!(await page.content()).includes(TOKEN)); assert.ok(!run.log.join('\n').includes(TOKEN));
  });
  await context.close(); await run.stop();
}

if (!fs.existsSync(path.join(SITE, 'index.html'))) throw new Error('Run `npm run market:b:build` first');
const browser = SERVE ? null : await chromium.launch({ ...(process.env.MARKET_BROWSER_EXECUTABLE ? { executablePath: process.env.MARKET_BROWSER_EXECUTABLE } : {}) });
const run = await program();
if (!ONLY || ONLY === 'views' || SERVE) fillPortfolio(run.app);
if (SERVE) { console.log(run.link()); await new Promise(() => {}); }
// Each has its own program, so all four can go at once. All programs are ready before the first window opens.
const [used, mine, plain] = await Promise.all([['use'], ['own'], ['bare', { token: false }]].map(([name, how]) => (!ONLY || ONLY === name ? program(how) : null)));
await Promise.all([
  !ONLY || ONLY === 'views' ? views(browser, run) : null,
  used ? use(browser, used).then(used.stop) : null,
  mine ? own(browser, mine).then(mine.stop) : null,
  plain ? bare(browser, plain) : null,
]);
await run.stop();
await browser.close();
console.log(notes.join('\n'));
if (failures.length) { console.error(`\n${failures.length} failed\n` + failures.join('\n')); process.exitCode = 1; } else console.log(`\nAll ${notes.length} checks passed`);
