// Up Ahead and the Planner share four text sizes and one typeface, at every
// text size setting. Also checks the pictures on Release cards.
//   PLANNER_DIST=dist node scripts/test_upahead_type_scale_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4208;
const BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const SHOTS = process.env.PLANNER_SHOTS;
const NOW = Date.parse('2026-12-22T08:00:00Z'), HOUR = 3_600_000, DAY = 24 * HOUR;
const PICTURE = 'https://www.keralatv.in/media/2026/12/alpha-550x310.jpg';
const item = (title, category, days, extra = {}) => ({ id: title, title, url: `https://example.org/${encodeURIComponent(title)}`, category, region: 'india', source: 'Kerala TV',
  sourceUrl: 'https://example.org/', publishedAt: NOW - HOUR, observedAt: NOW - HOUR, eventStartAt: NOW + days * DAY, eventEndAt: NOW + days * DAY + 2 * HOUR,
  expiryAt: NOW + days * DAY + 2 * HOUR, dateConfidence: 'exact', datePrecision: 'time', displayEligible: true, plannerEligible: true, ...extra });
const items = [item('Alpha OTT release date', 'movies', 2, { summary: 'Alpha OTT release date  Kerala TV', imageUrl: PICTURE }), item('Bravo movie release date', 'movies', 3, { summary: 'A family drama.' }),
  item('Charlie jazz concert', 'events', 1, { city: 'Chennai', region: 'tamil nadu', imageUrl: PICTURE }), item('Delta road lane closure', 'civic', 0, { city: 'Chennai', region: 'tamil nadu', eventStartAt: NOW - HOUR }),
  item('Echo rain warning for Chennai', 'weather_alerts', 0, { city: 'Chennai', region: 'tamil nadu', eventStartAt: NOW - HOUR })];
const snapshot = { schemaVersion: 1, fetchedAt: NOW - 600_000, items, pendingItems: [], acquisitionSummary: { status: 'success', byCategory: {} } };
const retail = { schemaVersion: 1, fetchedAt: NOW - HOUR, flyers: [], retailers: { 'pothys-in': { status: 'ok', checkedAt: NOW - HOUR } }, items: [{ id: `retail-${'1'.padStart(20, '0')}`,
  retailerId: 'pothys-in', title: 'Green Budget Silk Saree', url: 'https://www.pothys.com/products/a', price: 600, previousPrice: 1000, discountPercent: 40, currency: 'INR', channel: 'online',
  checkedAt: NOW - HOUR, expiresAt: NOW + 20 * HOUR, validUntil: null }] };
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT),
  '--strictPort', '--base', '/NWv-7/', '--outDir', process.env.PLANNER_DIST || 'dist'], { stdio: 'ignore' });
let browser;

async function check(name, options, theme, fontSize) {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', ...options });
  await context.addInitScript(settings => localStorage.setItem('dailyEventAI_settings', JSON.stringify(settings)), { theme, fontSize, upAhead: { locations: ['Chennai'] } });
  await context.route('**/*', route => {
    const url = route.request().url();
    const json = value => route.fulfill({ contentType: 'application/json', body: JSON.stringify(value) });
    if (url === PICTURE) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="550" height="310"><rect width="550" height="310" fill="teal"/></svg>' });
    if (!url.startsWith(BASE)) return route.fulfill({ status: /\/api\//.test(url) ? 503 : 200, body: '' });
    if (/\/data\/up_ahead\.json/.test(url)) return json(snapshot);
    if (/\/data\/retail_offers\.json/.test(url)) return json(retail);
    return /\/data\/(?:up_ahead|civic)\//.test(url) ? route.fulfill({ status: 404, body: '' }) : route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.install({ time: new Date(NOW) });
  const problems = [];
  page.on('pageerror', error => problems.push(String(error)));

  // Every visible text below the header: its size as a share of the reading size, and its typeface.
  const measure = async label => {
    const result = await page.evaluate(() => {
      const root = document.querySelector('.nw-themed'), seen = {};
      const probe = root.querySelector('main');
      const base = parseFloat(getComputedStyle(probe).fontSize), walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode.parentElement;
        // Icons and the week's day names have a fixed box.
        if (!/[\p{L}\p{N}]/u.test(walker.currentNode.textContent) || !node.offsetParent || node.closest('.header, .nw-week-strip button > span:first-child')) continue;
        const style = getComputedStyle(node), size = (parseFloat(style.fontSize) / base).toFixed(2);
        seen[`${size} ${style.fontFamily.split(',')[0].replace(/["']/g, '')}`] ??= `${node.className || node.tagName}: ${walker.currentNode.textContent.trim().slice(0, 30)}`;
      }
      return { base, seen, fits: document.documentElement.scrollWidth <= innerWidth };
    });
    const allowed = ['0.86 Inter', '1.00 Inter', '1.16 Inter', '1.35 Inter'];
    const others = Object.entries(result.seen).filter(([key]) => !allowed.includes(key));
    assert.deepEqual(others, [], `${name} ${label}: only four sizes and one typeface`);
    assert.ok(result.fits, `${name} ${label}: sideways scroll`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${label}.png` });
    return result.base;
  };

  await page.goto(`${BASE}#/up-ahead`);
  const tab = async label => { await page.locator('.ua-view-toggle button', { hasText: label }).first().click({ timeout: 30000 }); await page.waitForTimeout(300); };
  const sizes = [];
  for (const label of ['Suggested', 'Offers', 'Events', 'Alerts', 'Holidays', 'Civics', 'Release']) { await tab(label); sizes.push(await measure(label)); }

  const card = title => page.locator('.image-card', { hasText: title });
  await card('Alpha').locator('img.loaded').waitFor();
  assert.equal((await card('Alpha').innerText()).match(/Kerala TV/gi).length, 1, `${name}: the source is named once`);
  assert.equal(await card('Alpha').locator('.image-card__summary').count(), 0, `${name}: a repeated headline is not shown as a summary`);
  assert.match(await card('Bravo').innerText(), /A family drama\.[\s\S]*Kerala TV/, `${name}: a real summary stays`);
  assert.equal(await card('Bravo').locator('img').count(), 0);

  await page.goto(`${BASE}#/my-planner`);
  await page.locator('[role=tab]').first().waitFor();
  sizes.push(await measure('Week'));
  await page.locator('[role=tab]', { hasText: 'Ideas' }).click();
  await page.locator('.nw-idea .ua-card-picture').first().waitFor();
  sizes.push(await measure('Ideas'));
  assert.equal(new Set(sizes).size, 1, `${name}: the same reading size everywhere (${sizes})`);
  assert.ok(Math.abs(sizes[0] - (8 + 0.4 * fontSize)) < 0.1, `${name}: follows the text size setting`);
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
    check('phone-360-default', { ...phone, viewport: { width: 360, height: 792 } }, 'dark', 26),
    check('phone-360-largest', { ...phone, viewport: { width: 360, height: 792 } }, 'light', 34),
    check('phone-390-smallest', { ...phone, viewport: { width: 390, height: 844 } }, 'dark', 14),
    check('pc-1440', { viewport: { width: 1440, height: 900 } }, 'light', 18),
  ]);
} finally {
  await browser?.close();
  preview.kill();
}
