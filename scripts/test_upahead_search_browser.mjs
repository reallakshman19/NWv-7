// Drives the Up Ahead search box and the card pictures in the built site.
//   PLANNER_DIST=dist node scripts/test_upahead_search_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const PORT = 4205;
const BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const SHOTS = process.env.PLANNER_SHOTS;
const NOW = Date.parse('2026-12-22T08:00:00Z'), HOUR = 3_600_000, DAY = 24 * HOUR;
const item = (title, category, extra = {}) => ({ id: title, title, url: `https://example.org/${encodeURIComponent(title)}`, category, city: 'Chennai', region: 'tamil nadu',
  source: 'Example', sourceUrl: 'https://example.org/', publishedAt: NOW - HOUR, observedAt: NOW - HOUR, dateConfidence: 'exact', displayEligible: true, plannerEligible: true, ...extra });
const event = (title, days, extra) => item(title, 'events', { eventStartAt: NOW + days * DAY, eventEndAt: NOW + days * DAY + 2 * HOUR, expiryAt: NOW + days * DAY + 2 * HOUR, datePrecision: 'time', ...extra });
const items = [
  event('Croma gadget workshop', 1, { venue: 'Anna Nagar', imageUrl: 'https://pictures.example/good.svg', summary: 'Tickets from ₹499.' }),
  event('Pottery class', 2, { venue: 'Adyar', imageUrl: 'https://pictures.example/missing.png' }),
  event('Night run', 3, { venue: 'Besant Nagar', imageUrl: 'http://pictures.example/plain.png' }),
  ...Array.from({ length: 9 }, (_, i) => event(`Choir evening ${'ABCDEFGHI'[i]}`, 4, { venue: `Hall ${i}` })),
  item('Marina Road power shutdown in Anna Nagar', 'civic', { eventStartAt: NOW - HOUR, expiryAt: NOW + 9 * HOUR, datePrecision: 'time' }),
];
const pendingItems = [event('Margazhi pottery fair', 40, { venue: 'Island Grounds' })];
const snapshot = { schemaVersion: 1, fetchedAt: NOW - 600_000, items, pendingItems, acquisitionSummary: { status: 'success', byCategory: {} } };
const offers = await fs.readFile(new URL('../benchmarks/upahead/snapshot-2026-12-22/retail_offers.json', import.meta.url), 'utf8');
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT),
  '--strictPort', '--base', '/NWv-7/', '--outDir', process.env.PLANNER_DIST || 'dist'], { stdio: 'ignore' });
let browser;

async function check(name, options, theme) {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', ...options });
  await context.addInitScript(theme => localStorage.setItem('dailyEventAI_settings', JSON.stringify({ theme, upAhead: { locations: ['Chennai'] } })), theme);
  const referrers = [];
  await context.route('**/*', route => {
    const request = route.request(), url = request.url();
    if (url.startsWith('https://pictures.example/')) {
      referrers.push(request.headers().referer);
      return /good/.test(url) ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112"><rect width="112" height="112" fill="#c60"/></svg>' })
        : route.fulfill({ status: 404, body: '' });
    }
    if (!url.startsWith(BASE)) return route.fulfill({ status: /\/api\//.test(url) ? 503 : 200, body: '' });
    if (/\/data\/up_ahead\.json/.test(url)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify(snapshot) });
    if (/\/data\/retail_offers\.json/.test(url)) return route.fulfill({ contentType: 'application/json', body: offers });
    return /\/data\/(?:up_ahead|civic)\//.test(url) ? route.fulfill({ status: 404, body: '' }) : route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.install({ time: new Date(NOW) });
  const problems = [];
  page.on('pageerror', error => problems.push(String(error)));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
  await page.goto(`${BASE}#/up-ahead`);
  const box = page.getByRole('searchbox', { name: 'Search all Up Ahead tabs' });
  const group = label => page.locator('.ua-search-group', { has: page.getByRole('heading', { level: 2, name: label }) });
  const titles = async label => (await group(label).locator('h3').allInnerTexts()).map(text => text.trim());
  const look = async label => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label}: sideways scroll`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/search-${name}-${label}.png` });
  };

  // --- Pictures: shown when they load, gone when they do not, never over plain http
  await page.locator('.ua-view-toggle button', { hasText: 'Events' }).click({ timeout: 30000 });
  const card = text => page.locator('.nw-swipe-card', { hasText: text });
  await card('Croma gadget').locator('.ua-card-picture').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('.ua-card-picture')?.naturalWidth > 0);
  await card('Pottery class').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('.ua-card-picture').length === 1);
  assert.equal(await card('Night run').locator('img').count(), 0);
  assert.deepEqual(referrers.filter(Boolean), [], `${name}: picture sites are not told the page`);
  await look('pictures');

  // --- Search: every tab, now and later
  await box.fill('pottery');
  await group('Events').waitFor();
  assert.deepEqual(await titles('Events'), ['Pottery class', 'Margazhi pottery fair']);
  await box.fill('anna nagar');
  await group('Alerts and civics').waitFor();
  assert.deepEqual(await titles('Events'), ['Croma gadget workshop']);
  assert.deepEqual(await titles('Alerts and civics'), ['Marina Road power shutdown in Anna Nagar']);
  await look('two-tabs');
  await box.fill('choir');
  await page.getByRole('button', { name: 'Show more (3)' }).click();
  assert.equal((await titles('Events')).length, 9);
  await box.fill('amazon');
  await group('Shop prices and flyers').waitFor();
  await look('offers');
  await box.fill('christmas');
  await group('Holidays').waitFor();
  await box.fill('zzzz');
  await page.getByText('Nothing found for “zzzz”').waitFor();
  await look('nothing');

  // --- A result can be planned; clearing or opening a tab ends the search
  await box.fill('pottery class');
  await group('Events').locator('.nw-plan-btn').first().click();
  await page.locator('.nw-toast', { hasText: 'Planned for' }).waitFor();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  assert.equal(await page.locator('.ua-search-group').count(), 0);
  await card('Croma gadget').waitFor();
  await box.fill('choir');
  await page.locator('.ua-view-toggle button', { hasText: 'Holidays' }).click();
  assert.equal(await box.inputValue(), '');
  const small = await page.evaluate(() => [...document.querySelectorAll('.ua-search input, .ua-search button')].filter(node => node.getBoundingClientRect().height < 43.5).length);
  assert.equal(small, 0, `${name}: controls under 44px`);
  assert.deepEqual(problems, [], name);
  await context.close();
  console.log('PASS:', name);
}

try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(BASE)).ok) break; } catch { /* starting */ }
    if (attempt === 40) throw Error('Preview did not start');
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  browser = await chromium.launch(process.env.PLANNER_BROWSER_EXECUTABLE ? { executablePath: process.env.PLANNER_BROWSER_EXECUTABLE, args: ['--no-sandbox'] } : {});
  await check('phone', { viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true }, 'dark');
  await check('pc', { viewport: { width: 1440, height: 900 } }, 'light');
} finally {
  await browser?.close();
  preview.kill();
}
