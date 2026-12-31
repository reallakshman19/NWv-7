// Drives the Offers tab of the built site: types, stores, airlines, categories, in-store
// offers, areas, saved choices, official links and shops whose prices could not be read.
//   PLANNER_DIST=dist node scripts/test_upahead_offers_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { checkedStoreOffers } from '../src/services/checkedStoreOffers.js';

const PORT = 4201;
const BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const SHOTS = process.env.PLANNER_SHOTS;
const NOW = Date.parse('2027-01-02T08:00:00Z'), HOUR = 3_600_000;
const price = (n, retailerId, title, url) => ({ id: `retail-${String(n).padStart(20, '0')}`, retailerId, title, url, price: 600, previousPrice: 1000,
  discountPercent: 40, currency: 'INR', channel: 'online', checkedAt: NOW - HOUR, expiresAt: NOW + 20 * HOUR, validUntil: null });
const inStore = (n, retailerId, shop, title, url, endDateKey, note = null) => {
  const checkedAt = NOW - HOUR, validUntil = Date.parse(`${endDateKey}T20:00:00Z`);
  return { id: `store-${String(n).padStart(20, '0')}`, kind: 'store', retailerId, shop, title, note, url, checkedAt, endDateKey, validUntil, expiresAt: Math.min(validUntil, checkedAt + 24 * HOUR) };
};
const ok = { status: 'ok', checkedAt: NOW - HOUR };
const failed = { status: 'unavailable', checkedAt: NOW - HOUR, error: 'HTTP_403' };
const retail = { schemaVersion: 1, fetchedAt: NOW - HOUR, flyers: [],
  storeOffers: [inStore(2, 'lulu-oman', 'LuLu Oman', 'Big Value Days', 'https://www.calameo.com/lulu/read/002539577bbdf7511ccbe', '2027-01-06'),
    inStore(3, 'lulu-oman', 'LuLu Oman', '50% Off Chocolates & Wafer Rolls', 'https://www.calameo.com/lulu/read/002539577036daace3510', '2027-01-02', 'Selected Outlets only'),
    inStore(4, 'lulu-oman', 'LuLu Oman', 'Ended yesterday', 'https://www.calameo.com/lulu/read/00253957796c3c12f60b2', '2027-01-01')],
  airlineOffers: [{ id: 'airline-'.padEnd(28, '1'), airline: 'oman-air', title: 'Global Sale', benefit: 'Up to 20% off', terms: 'Seats are limited.', bookBy: '2027-01-02',
    offsetMinutes: 240, url: 'https://services.omanair.com/PressRelease/a-global-sale', checkedAt: NOW - HOUR }],
  retailers: { 'lulu-oman': { ...failed, channels: { online: failed, offline: { ...ok, offers: 2 } } },
    'lotus-in': ok, 'pothys-in': ok, 'amazon-in': ok, 'flipkart-in': failed },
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
  await context.addInitScript(theme => { if (!localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify({ theme, upAhead: { locations: ['Pune', 'Muscat'] } })); }, theme);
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
  // On a phone the filters are folded behind one button.
  const filters = async open => {
    const toggle = page.locator('.ua-tab-view .ua-filter-toggle');
    if (await toggle.isVisible() && (await toggle.getAttribute('aria-expanded') === 'true') !== open) await toggle.click();
  };
  const openOffers = async () => {
    await page.locator('.ua-view-toggle button', { hasText: 'Offers' }).first().click({ timeout: 30000 });
    await page.locator('.ua-offer-filters').waitFor({ state: 'attached' });
    await filters(true);
  };
  const titles = () => page.locator('.ua-tab-view .modern-card h3').allInnerTexts();
  const shows = async (expected, label) => {
    await page.waitForFunction(n => document.querySelectorAll('.ua-tab-view .modern-card h3').length === n, expected.length, { timeout: 10000 }).catch(() => {});
    assert.deepEqual((await titles()).map(text => text.split(' ')[0]).sort(), [...expected].sort(), `${name}: ${label}`);
  };
  const button = label => page.getByRole('button', { name: label, exact: true });
  const fits = async label => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label}: sideways scroll`);
    const small = await page.evaluate(() => [...document.querySelectorAll('.ua-offer-filters button, .ua-offer-filters select, .ua-offer-filters input, .ua-offer-directory a, .ua-offer-directory summary')]
      .filter(node => node.offsetParent && node.getBoundingClientRect().height < 43.5).map(node => node.textContent));
    assert.deepEqual(small, [], `${name} ${label}: controls under 44px`);
  };
  const shot = async label => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${label}.png`, fullPage: true }); };

  await openOffers();
  const airIndia = ['Premium', 'First', 'Student', 'Senior'];
  const online = ['Sony', 'Green', 'Organic', ...airIndia, 'Global', 'IndiGo', 'Croma'];
  await shows(online, 'Pune sees every nationwide offer');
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
  await shows([...airIndia, 'Global', 'IndiGo'], 'airlines');
  assert.match(await page.locator('.ua-airline-card', { hasText: 'Oman Air' }).innerText(), /Global Sale[\s\S]*Up to 20% off[\s\S]*Book by 2 January 2027/);
  assert.match(await page.locator('.ua-offer-directory').innerText(), /SpiceJet: .*suspended until 21 January 2027/);
  await fits('airlines');
  await shot('airlines');
  await page.getByRole('combobox', { name: 'Airline or site' }).selectOption('air-india');
  await shows(airIndia, 'one airline');
  await page.getByRole('combobox', { name: 'Airline or site' }).selectOption('salamair');
  await shows([], 'another airline');
  await button('Food').click();
  await page.getByText(/No verified food offers feed/).waitFor();
  assert.equal(await page.locator('.ua-retail-panel').count(), 0, `${name}: no empty price panel for food`);
  await fits('food');
  await shot('food');

  // A choice made for the Online list used to leave only links under Offline.
  const offline = page.getByTitle('Local offline offers near your locations');
  const firstCardShows = async label => {
    await page.locator('.ua-store-card').first().waitFor();
    if (!options.isMobile) return;
    await page.evaluate(() => scrollTo(0, 0));
    const [top, height] = await page.evaluate(() => [document.querySelector('.ua-store-card h3').getBoundingClientRect().bottom, innerHeight]);
    assert.ok(top < height - 60, `${name} ${label}: the first card starts at ${Math.round(top)} of ${height}`);
  };
  for (const type of ['Food', 'Airlines & travel']) {
    await page.getByTitle('Online offers (e-commerce & airlines)').click();
    await button(type).click();
    await offline.click();
    await filters(false);
    await firstCardShows(type);
    await shot(`offline-after-${type.split(' ')[0].toLowerCase()}`);
    await filters(true);
    assert.equal(await button('All types').getAttribute('aria-pressed'), 'true', `${name}: ${type} does not carry over`);
    assert.equal(await button(type).count(), 0, `${name}: no ${type} in store`);
  }
  await page.getByTitle('Online offers (e-commerce & airlines)').click();
  assert.equal(await button('Airlines & travel').getAttribute('aria-pressed'), 'true', `${name}: Online keeps its own choice`);
  await button('Food').click();

  await page.reload();
  await openOffers();
  assert.equal(await button('Food').getAttribute('aria-pressed'), 'true', `${name}: choices survive a reload`);
  await button('Clear filters').click();
  await shows(online, 'cleared');

  await offline.click();
  // Read by hand, these change with each check; the page folds them after ten cards.
  const byHand = checkedStoreOffers(NOW).length;
  await page.waitForFunction(n => document.querySelectorAll('.ua-tab-view .modern-card h3').length === n, Math.min(10, 2 + byHand) + 1);
  const cards = await titles();
  for (const title of ['50% Off Chocolates & Wafer Rolls', 'Big Value Days', 'Croma year-end sale on laptops'])
    assert.ok(cards.some(text => text.startsWith(title)), `${name}: ${title} is in store, also on its last day`);
  assert.ok(!cards.includes('Ended yesterday'), `${name}: an ended offer is gone`);
  const text = await page.locator('.ua-tab-view').innerText();
  assert.match(text, /In store · Selected Outlets only/);
  assert.match(text, /From news reports\. Check that your branch takes part\./);
  assert.equal(await page.getByRole('link', { name: /HyperMax Oman/ }).last().getAttribute('href'), 'https://www.hypermax.com.om/mafomn/en/shop/storespromotions');
  await page.getByLabel('Area or postal code').fill('Al Hail');
  await page.getByLabel('Area or postal code').press('Enter');
  await page.getByText(/City Centre Muscat · In this area/).first().waitFor();
  await fits('in store');
  await shot('in-store');
  await page.getByRole('combobox', { name: 'Store' }).selectOption('lulu-oman');
  await shows(['Big', '50%'], 'one shop');
  await page.getByRole('combobox', { name: 'Store' }).selectOption('croma');
  await page.getByText(/Your filters hide \d+ in-store offers/).waitFor();
  await button('Show all offers').click();
  await filters(false);
  await firstCardShows('after Show all');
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
