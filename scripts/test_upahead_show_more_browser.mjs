// Drives the long Offers and Alerts tabs of the built site: a short first page,
// every shop on it, warnings first and never folded away, everything reachable.
//   PLANNER_DIST=dist node scripts/test_upahead_show_more_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4207;
const BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const SHOTS = process.env.PLANNER_SHOTS;
const NOW = Date.parse('2026-12-22T08:00:00Z'), HOUR = 3_600_000;
const SHOPS = [['lotus-in', 'https://www.lotuselectronics.com/product/tv/a/'], ['pothys-in', 'https://www.pothys.com/products/a'], ['amazon-in', 'https://www.amazon.in/dp/B0000000']];
const prices = SHOPS.flatMap(([retailerId, url], shop) => Array.from({ length: [16, 6, 2][shop] }, (_, i) => ({ id: `retail-${String(shop * 100 + i).padStart(20, '0')}`,
  retailerId, title: `Offer ${shop}-${i}`, url: `${url}${10 + i}`, price: 600, previousPrice: 1000, discountPercent: 40, currency: 'INR', channel: 'online',
  checkedAt: NOW - HOUR, expiresAt: NOW + 20 * HOUR, validUntil: null })));
const ok = { status: 'ok', checkedAt: NOW - HOUR };
const retail = { schemaVersion: 1, fetchedAt: NOW - HOUR, flyers: [], retailers: Object.fromEntries(SHOPS.map(([id]) => [id, ok])), items: prices };
const item = (title, category, extra = {}) => ({ id: title, title, url: `https://example.org/${encodeURIComponent(title)}`, category, city: 'Delhi', region: 'delhi ncr',
  source: 'Example', sourceUrl: 'https://example.org/', publishedAt: NOW - HOUR, observedAt: NOW - HOUR, eventStartAt: NOW - HOUR, eventEndAt: NOW + 9 * HOUR,
  expiryAt: NOW + 9 * HOUR, dateConfidence: 'exact', datePrecision: 'time', displayEligible: true, plannerEligible: true, ...extra });
const works = ['Aerocity', 'Bawana', 'Chanakyapuri', 'Dwarka', 'Hauz Khas', 'Janakpuri', 'Karol Bagh', 'Lajpat Nagar', 'Mehrauli', 'Narela', 'Okhla', 'Pitampura']
  .map(place => item(`${place} road lane closure`, 'civic', { sourceGroup: 'delhi-traffic' }));
const hazards = ['Dense Fog', 'Heat Wave', 'Thunderstorm', 'Cold Wave', 'Hailstorm', 'Gale', 'Heavy Rain', 'Dust Storm'];
const warnings = hazards.map(hazard => item(`${hazard} warning for Delhi`, 'weather_alerts', { sourceGroup: 'ndma-sachet', source: 'NDMA SACHET', hazard,
  severity: 'Moderate', occurrenceId: `ndma-sachet:${hazard}:Delhi` }));
const snapshot = count => ({ schemaVersion: 1, fetchedAt: NOW - 600_000, items: [...works, ...warnings.slice(0, count)], pendingItems: [], acquisitionSummary: { status: 'success', byCategory: {} } });
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT),
  '--strictPort', '--base', '/NWv-7/', '--outDir', process.env.PLANNER_DIST || 'dist'], { stdio: 'ignore' });
let browser;

async function check(name, options, theme, warned) {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', ...options });
  await context.addInitScript(theme => localStorage.setItem('dailyEventAI_settings', JSON.stringify({ theme, upAhead: { locations: ['Delhi'] } })), theme);
  await context.route('**/*', route => {
    const url = route.request().url();
    const json = value => route.fulfill({ contentType: 'application/json', body: JSON.stringify(value) });
    if (!url.startsWith(BASE)) return route.fulfill({ status: /\/api\//.test(url) ? 503 : 200, body: '' });
    if (/\/data\/up_ahead\.json/.test(url)) return json(snapshot(warned));
    if (/\/data\/retail_offers\.json/.test(url)) return json(retail);
    return /\/data\/(?:up_ahead|civic)\//.test(url) ? route.fulfill({ status: 404, body: '' }) : route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.install({ time: new Date(NOW) });
  const problems = [];
  page.on('pageerror', error => problems.push(String(error)));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
  const cards = page.locator('.ua-tab-view .modern-card h3');
  const more = page.getByRole('button', { name: /^Show more \(/ }), fewer = page.getByRole('button', { name: 'Show fewer' });
  const count = async (expected, label) => {
    await page.waitForFunction(n => document.querySelectorAll('.ua-tab-view .modern-card h3').length === n, expected).catch(() => {});
    assert.equal(await cards.count(), expected, `${name}: ${label}`);
  };
  const open = tab => page.locator('.ua-view-toggle button', { hasText: tab }).first().click({ timeout: 30000 });
  const fits = async label => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label}: sideways scroll`);
    assert.ok((await page.locator('.ua-more').evaluateAll(all => all.map(node => node.getBoundingClientRect().height))).every(height => height >= 43.5), `${name} ${label}: button under 44px`);
  };
  const shot = async label => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${label}.png`, fullPage: true }); };

  await page.goto(`${BASE}#/up-ahead`);
  await open('Offers');
  await count(10, 'first page of offers');
  assert.deepEqual((await cards.allInnerTexts()).slice(0, 4), ['Offer 0-0', 'Offer 1-0', 'Offer 2-0', 'Offer 0-1'], `${name}: every shop is on the first page`);
  await fits('offers');
  await shot('offers');
  const before = await cards.allInnerTexts();
  await more.focus();
  await page.keyboard.press('Enter');
  await count(20, 'second page of offers');
  assert.deepEqual((await cards.allInnerTexts()).slice(0, 10), before, `${name}: the first page stays in place`);
  assert.equal(await page.evaluate(() => document.activeElement.closest('.modern-card')?.querySelector('h3').innerText), await cards.nth(10).innerText(), `${name}: focus on the first added offer`);
  await more.click();
  await count(24, 'every offer');
  assert.equal(new Set(await cards.allInnerTexts()).size, 24, `${name}: no offer twice`);
  assert.equal(await more.count(), 0);
  const filters = page.getByRole('combobox', { name: 'Store' });
  await filters.selectOption('lotus-in');
  await count(10, 'a filter starts again at its first page');
  await filters.selectOption('amazon-in');
  await count(2, 'one shop');
  assert.equal(await page.locator('.ua-more').count(), 0, `${name}: no button for a short list`);

  await open('Alerts');
  const first = Math.max(6, warned), total = works.length + warned;
  await count(first, 'first page of alerts');
  const titles = await cards.allInnerTexts();
  assert.ok(titles.slice(0, warned).every(title => /warning/.test(title)), `${name}: warnings come first`);
  assert.match(await page.locator('.civic-v2-toolbar').innerText(), new RegExp(`${total} notices`));
  await fits('alerts');
  await shot('alerts');
  while (await more.count()) await more.click();
  await count(total, 'every alert');
  await fewer.click();
  await count(first, 'folded back');
  await open('Civics');
  await count(works.length, 'Civics is not shortened');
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
  browser = await chromium.launch(process.env.PLANNER_BROWSER_EXECUTABLE
    ? { executablePath: process.env.PLANNER_BROWSER_EXECUTABLE, args: ['--no-sandbox'] } : {});
  const phone = { hasTouch: true, isMobile: true };
  await Promise.all([
    check('phone-360', { ...phone, viewport: { width: 360, height: 740 } }, 'dark', 2),
    check('phone-390', { ...phone, viewport: { width: 390, height: 844 } }, 'light', 8),
    check('tablet-768', { viewport: { width: 768, height: 1024 } }, 'dark', 0),
    check('pc-1440', { viewport: { width: 1440, height: 900 } }, 'light', 8),
  ]);
} finally {
  await browser?.close();
  preview.kill();
}
