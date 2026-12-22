// Drives the Offers tab of the built site: types, stores, airlines, categories,
// saved choices, official links and shops whose prices could not be read.
//   PLANNER_DIST=dist node scripts/test_upahead_offers_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4201;
const BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const SHOTS = process.env.PLANNER_SHOTS;
const NOW = Date.parse('2026-12-22T08:00:00Z'), HOUR = 3_600_000;
const price = (n, retailerId, title, url) => ({ id: `retail-${String(n).padStart(20, '0')}`, retailerId, title, url, price: 600, previousPrice: 1000,
  discountPercent: 40, currency: 'INR', channel: 'online', checkedAt: NOW - HOUR, expiresAt: NOW + 20 * HOUR, validUntil: null });
const ok = { status: 'ok', checkedAt: NOW - HOUR };
const failed = { status: 'unavailable', checkedAt: NOW - HOUR, error: 'HTTP_403' };
const retail = { schemaVersion: 1, fetchedAt: NOW - HOUR, flyers: [], retailers: { 'lotus-in': ok, 'pothys-in': ok, 'amazon-in': ok, 'flipkart-in': failed },
  items: [price(1, 'lotus-in', 'Sony Bravia television 55 inch', 'https://www.lotuselectronics.com/product/tv/a/1'),
    price(2, 'pothys-in', 'Green Budget Silk Saree', 'https://www.pothys.com/products/a'),
    price(3, 'amazon-in', 'Organic cow ghee 1 litre', 'https://www.amazon.in/dp/B000000001')] };
const news = (title, category, extra = {}) => ({ id: title, title, url: `https://example.org/${encodeURIComponent(title)}`, category, region: 'india', source: 'Example News',
  publishedAt: NOW - HOUR, eventStartAt: null, eventEndAt: null, expiryAt: NOW + 40 * HOUR, dateConfidence: 'unknown', displayEligible: true, ...extra });
const combined = { schemaVersion: 1, fetchedAt: NOW - 600_000, pendingItems: [], acquisitionSummary: { status: 'success', byCategory: {} },
  items: [news('IndiGo launches winter sale', 'airlines'), news('Croma year-end sale on laptops', 'shopping', { offerMarket: 'india' })] };
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT),
  '--strictPort', '--base', '/NWv-7/', '--outDir', process.env.PLANNER_DIST || 'dist'], { stdio: 'ignore' });
let browser;

async function check(name, options, theme) {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', ...options });
  await context.addInitScript(theme => { if (!localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify({ theme, upAhead: { locations: ['Pune'] } })); }, theme);
  await context.route('**/*', route => {
    const url = route.request().url();
    const json = value => route.fulfill({ contentType: 'application/json', body: JSON.stringify(value) });
    if (!url.startsWith(BASE)) return route.fulfill({ status: /\/api\//.test(url) ? 503 : 200, body: '' });
    if (/\/data\/up_ahead\.json/.test(url)) return json(combined);
    if (/\/data\/retail_offers\.json/.test(url)) return json(retail);
    return /\/data\/up_ahead\//.test(url) ? route.fulfill({ status: 404, body: '' }) : route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.install({ time: new Date(NOW) });
  const problems = [];
  page.on('pageerror', error => problems.push(String(error)));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
  await page.goto(`${BASE}#/up-ahead`);
  const openOffers = async () => {
    await page.locator('.ua-view-toggle button', { hasText: 'Offers' }).first().click({ timeout: 30000 });
    await page.locator('.ua-offer-filters').waitFor();
  };
  const titles = () => page.locator('.ua-tab-view .modern-card h3').allInnerTexts();
  const shows = async (expected, label) => {
    await page.waitForFunction(n => document.querySelectorAll('.ua-tab-view .modern-card h3').length === n, expected.length, { timeout: 10000 }).catch(() => {});
    assert.deepEqual((await titles()).map(text => text.split(' ')[0]).sort(), [...expected].sort(), `${name}: ${label}`);
  };
  const button = label => page.getByRole('button', { name: label, exact: true });
  const fits = async label => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label}: sideways scroll`);
    const small = await page.evaluate(() => [...document.querySelectorAll('.ua-offer-filters button, .ua-offer-filters select, .ua-offer-directory a')]
      .filter(node => node.offsetParent && node.getBoundingClientRect().height < 43.5).map(node => node.textContent));
    assert.deepEqual(small, [], `${name} ${label}: controls under 44px`);
  };
  const shot = async label => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${label}.png`, fullPage: true }); };

  await openOffers();
  await shows(['Sony', 'Green', 'Organic', 'IndiGo', 'Croma'], 'Pune sees every nationwide offer');
  assert.match(await page.locator('.ua-tab-view').innerText(), /End date not given\. Check with the airline/);
  await fits('all offers');
  await shot('all');

  await button('Electronics & fashion').click();
  await shows(['Sony', 'Green', 'Croma'], 'electronics and fashion');
  await page.getByRole('combobox', { name: 'Category' }).selectOption('fashion');
  await shows(['Green'], 'fashion');
  await page.getByRole('combobox', { name: 'Category' }).selectOption('all');
  await page.getByRole('combobox', { name: 'Store' }).selectOption('flipkart-in');
  await shows([], 'no Flipkart prices after a failed read');
  assert.equal(await page.locator('.ua-offer-directory a').getAttribute('href'), 'https://www.flipkart.com/offers-store');
  await page.locator('.ua-retail-status summary').click();
  assert.match(await page.locator('.ua-retail-status').innerText(), /Flipkart India: Prices could not be read\. Use the official page/);
  assert.match(await page.locator('.ua-retail-status').innerText(), /Amazon India: 1 current offer/, `${name}: a filter does not mark a shop as expired`);
  await shot('flipkart');

  await button('Airlines & travel').click();
  await shows(['IndiGo'], 'airlines');
  await page.getByRole('combobox', { name: 'Airline or site' }).selectOption('air-india');
  await shows([], 'another airline');
  await button('Food').click();
  await page.getByText(/No verified food offers feed/).waitFor();
  assert.equal(await page.locator('.ua-retail-panel').count(), 0, `${name}: no empty price panel for food`);
  await fits('food');
  await shot('food');

  await page.reload();
  await openOffers();
  assert.equal(await button('Food').getAttribute('aria-pressed'), 'true', `${name}: choices survive a reload`);
  await button('Clear filters').click();
  await shows(['Sony', 'Green', 'Organic', 'IndiGo', 'Croma'], 'cleared');
  assert.deepEqual(problems, [], name);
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
    check('phone-360', { ...phone, viewport: { width: 360, height: 740 } }, 'dark'),
    check('phone-390', { ...phone, viewport: { width: 390, height: 844 } }, 'light'),
    check('tablet-768', { viewport: { width: 768, height: 1024 } }, 'dark'),
    check('pc-1440', { viewport: { width: 1440, height: 900 } }, 'light'),
  ]);
} finally {
  await browser?.close();
  preview.kill();
}
