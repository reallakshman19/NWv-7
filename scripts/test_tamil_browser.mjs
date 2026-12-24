/**
 * The app in Tamil, in a real browser: switching in Settings, reloading, using the pages, and English left as it was.
 *   TAMIL_DIST=<built site> NW_BROWSER=<path to Chromium, optional> node scripts/test_tamil_browser.mjs
 */
import assert from 'node:assert/strict';
import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, join } from 'node:path';
import { chromium, devices } from 'playwright';

const dist = process.env.TAMIL_DIST || 'dist';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((request, response) => {
  let file = join(dist, decodeURIComponent(new URL(request.url, 'http://x').pathname).replace(/^\/NWv-7/, '') || '/');
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(response);
});
await new Promise(done => server.listen(0, done));
const site = `http://127.0.0.1:${server.address().port}/NWv-7/`;
const browser = await chromium.launch({ executablePath: process.env.NW_BROWSER || undefined });
const TAMIL = /[\u0B80-\u0BFF]/;
let done = 0;

async function check(name, device, saved, run) {
  const context = await browser.newContext({ ...device, serviceWorkers: 'block', locale: 'en-IN', timezoneId: 'Asia/Muscat' });
  if (saved) await context.addInitScript(value => { if (!localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify({ schemaVersion: 2, ...value })); }, saved);
  const page = await context.newPage(); const errors = []; const files = [];
  page.on('pageerror', error => errors.push(String(error))); page.on('request', request => files.push(request.url()));
  const open = async (route, wait) => { await page.goto(`${site}#/${route}`); await page.locator(wait).first().waitFor({ timeout: 20000 }); };
  try { await run({ page, open, files }); assert.deepEqual(errors, []); done += 1; console.log('ok  ', name); }
  catch (error) { console.log('FAIL', name, '\n', error); process.exitCode = 1; }
  await context.close();
}
const phone = devices['Pixel 7']; const small = { ...phone, viewport: { width: 360, height: 740 } }; const computer = { viewport: { width: 1366, height: 900 } };
const label = page => page.locator('.bottom-nav [data-nav-cycle=primary] [data-nav-path="/my-planner"] .bottom-nav__label, .bottom-nav--desktop [data-nav-path="/my-planner"] .bottom-nav__label').first();
const loadsTamil = files => files.some(file => /tamilPage/.test(file));

const checks = [
  ['English loads nothing of it', phone, null, async ({ page, open, files }) => {
    await open('my-planner', '[role=tab]'); await page.waitForTimeout(1500);
    assert.equal(loadsTamil(files), false); assert.equal(await label(page).textContent(), 'Planner'); assert.equal(TAMIL.test(await page.locator('body').innerText()), false);
  }],
  ['switch in Settings, reload, switch back', computer, null, async ({ page, open }) => {
    await open('settings', '.settings-select'); const before = await page.locator('.settings-tab-content').innerText();
    const language = page.getByLabel('Language / மொழி'); await language.selectOption('ta');
    await page.waitForFunction(() => document.documentElement.lang === 'ta'); assert.equal(await page.locator('.header__back [role=heading]').textContent(), 'அமைப்புகள்');
    await page.reload(); await page.getByText('தோற்றம்').first().waitFor(); assert.equal(await label(page).textContent(), 'திட்டம்');
    await language.selectOption('en'); await page.waitForFunction(() => document.documentElement.lang === 'en');
    assert.equal(await page.locator('.settings-tab-content').innerText(), before); assert.equal(await label(page).textContent(), 'Planner');
  }],
  ['no English flash when the app opens', phone, { language: 'ta' }, async ({ page }) => {
    await page.addInitScript(() => { window.seen = []; const look = () => { const text = document.querySelector('.bottom-nav__label')?.textContent; if (text) window.seen.push(text); requestAnimationFrame(look); }; look(); });
    await page.goto(`${site}#/my-planner`); await page.locator('[role=tab]').first().waitFor(); await page.waitForTimeout(800);
    assert.deepEqual([...new Set(await page.evaluate(() => window.seen))], ['முகப்பு']);
  }],
  ['a new Planner item keeps the reader\'s words, and the tabs fit a small phone', small, { language: 'ta' }, async ({ page, open }) => {
    await open('my-planner', '[role=tab]'); await page.getByRole('button', { name: '+ புதியது சேர்', exact: true }).click();
    await page.getByLabel('தலைப்பு').fill('Buy milk and Weather'); await page.getByRole('button', { name: 'சேர்', exact: true }).last().click();
    const item = page.locator('.nw-plan-item', { hasText: 'Buy milk and Weather' }).first(); await item.waitFor();
    assert.match(await page.getByRole('tab').first().textContent(), /வாரம்\s*1/);
    await page.getByRole('tab', { name: /யோசனைகள்/ }).click(); await page.getByRole('tab', { name: /வாரம்/ }).click(); await item.waitFor();
    const tabs = page.getByRole('tab'); const width = page.viewportSize().width;
    for (let i = 0; i < await tabs.count(); i += 1) { const box = await tabs.nth(i).boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= width + 1, `tab ${i} is cut`); }
  }],
  ['headlines are the same in both languages', computer, { language: 'ta' }, async ({ page, open }) => {
    const read = async () => { await open('tech-social', '.hub-card'); await page.waitForTimeout(1500); return page.locator('.hub-card h3, .hub-card__title').allTextContents(); };
    const tamil = await read(); assert.ok(tamil.length > 5); assert.match(await page.locator('main').innerText(), /உங்களுக்காக/);
    await page.evaluate(() => { const saved = JSON.parse(localStorage.getItem('dailyEventAI_settings')); localStorage.setItem('dailyEventAI_settings', JSON.stringify({ ...saved, language: 'en' })); });
    await page.reload(); assert.deepEqual(await read(), tamil);
  }],
  ['pages for later keep their English, with a Tamil menu', phone, { language: 'ta' }, async ({ page, open }) => {
    await open('insight', '.bottom-nav__label'); await page.waitForTimeout(2500);
    assert.equal(await label(page).textContent(), 'திட்டம்'); await page.getByRole('heading', { name: 'Top insights' }).waitFor();
  }],
  ...[['up-ahead', 'வருபவை'], ['weather', 'அடுத்த சில மணிநேரம்'], ['following', 'பின்தொடர்பவை'], ['more', 'நாளிதழ்'], ['refresh', 'இப்போதே புதுப்பி']].flatMap(([route, text]) => [['phone', small], ['computer', computer]].map(([name, device]) =>
    [`${route} on a ${name} is in Tamil and fits`, device, { language: 'ta', followedTopics: [{ id: 't', name: 'Cricket', query: 'Cricket' }] }, async ({ page, open }) => {
      await open(route, `text=${text}`); await page.waitForTimeout(1200);
      const { wide, screen } = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth, screen: document.documentElement.clientWidth }));
      assert.ok(wide <= screen + 1, `wider than the screen: ${wide} > ${screen}`);
    }]))
];
const queue = [...checks];
await Promise.all([0, 1, 2, 3].map(async () => { while (queue.length) await check(...queue.shift()); }));
await browser.close(); server.close();
console.log(`${done} of ${checks.length} passed`);
