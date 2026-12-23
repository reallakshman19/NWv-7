// Drives the built site through city choices: search, one tab with its own
// cities, only the chosen files downloaded, a reload and a missing file.
//   PLANNER_DIST=dist node scripts/test_upahead_places_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4199;
const BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const SHOTS = process.env.PLANNER_SHOTS;
const NOW = Date.parse('2026-12-22T08:00:00Z'), DAY = 86_400_000;
const event = (title, city, region) => ({ id: title, title, url: `https://example.org/${encodeURIComponent(title)}`, category: 'events', city, region,
  publishedAt: NOW - 3_600_000, eventStartAt: NOW + 2 * DAY, eventEndAt: NOW + 2 * DAY + 7_200_000, expiryAt: NOW + 2 * DAY + 7_200_000,
  datePrecision: 'time', dateConfidence: 'explicit', plannerEligible: true, displayEligible: true });
const files = {
  chennai: [event('Marina kite show', 'Chennai', 'tn')], mumbai: [event('Worli book walk', 'Mumbai', 'maharashtra')],
  kochi: [event('Harbour music night', 'Kochi', 'kerala')], muscat: [event('Mutrah craft evening', 'Muscat', 'oman')], oman: [],
  india: [event('Maharashtra craft week', null, 'maharashtra'), event('National science day fair', null, 'india')],
};
const summary = { status: 'success', byCategory: {} };
const combined = { schemaVersion: 1, fetchedAt: NOW - 600_000, items: [...files.chennai, ...files.muscat, files.india[1]], pendingItems: [], acquisitionSummary: summary };
const manifest = { schemaVersion: 1, fetchedAt: NOW - 600_000, acquisitionSummary: summary, sourceStatuses: {},
  places: Object.keys(files).map(id => ({ id, name: id, kind: ['india', 'oman'].includes(id) ? 'country' : 'city', path: `${id}.json` })) };
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT),
  '--strictPort', '--base', '/NWv-7/', '--outDir', process.env.PLANNER_DIST || 'dist'], { stdio: 'ignore' });
let browser;

async function check(name, options, theme) {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', ...options });
  await context.addInitScript(theme => { if (!localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify({ theme, upAhead: { locations: ['Chennai', 'Muscat'] } })); }, theme);
  const asked = new Set();
  let missing = null;
  await context.route('**/*', route => {
    const url = route.request().url();
    const json = value => route.fulfill({ contentType: 'application/json', body: JSON.stringify(value) });
    if (!url.startsWith(BASE)) return route.fulfill({ status: /\/api\//.test(url) ? 503 : 200, body: '' });
    if (/\/data\/up_ahead\.json/.test(url)) { asked.add('combined'); return json(combined); }
    const place = url.match(/\/data\/up_ahead\/([a-z-]+)\.json/)?.[1];
    if (!place) return route.continue();
    asked.add(place);
    if (place === missing || (place !== 'manifest' && !files[place])) return route.fulfill({ status: 404, body: '' });
    return json(place === 'manifest' ? manifest : { schemaVersion: 1, place, fetchedAt: NOW - 600_000, items: files[place], pendingItems: [] });
  });
  const page = await context.newPage();
  await page.clock.install({ time: new Date(NOW) });
  const problems = [];
  page.on('pageerror', error => problems.push(String(error)));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
  await page.goto(`${BASE}#/up-ahead`);
  await page.locator('.nw-plan-btn').first().waitFor({ timeout: 30000 });
  const tab = label => page.locator('.ua-view-toggle button', { hasText: label }).first().click();
  const card = title => page.locator('.ua-tab-view h3', { hasText: title });
  const button = label => page.getByRole('button', { name: label, exact: true });
  const pick = async (search, city) => { await page.getByRole('searchbox', { name: 'Find a city or state' }).fill(search); await page.getByRole('checkbox', { name: new RegExp(`^${city}`) }).click(); };
  const fits = async label => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label}: sideways scroll`);
    const small = await page.evaluate(() => [...document.querySelectorAll('.nw-chips button, .nw-sheet button, .nw-place-search input, .nw-place-list label')]
      .filter(node => node.offsetParent && node.getBoundingClientRect().height < 43.5).map(node => node.textContent));
    assert.deepEqual(small, [], `${name} ${label}: controls under 44px`);
  };
  const shot = async label => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${label}.png` }); };

  await tab('Events');
  await card('Marina kite show').waitFor();
  assert.deepEqual([...asked], ['combined'], `${name}: home cities use the combined file only`);

  await button('Change cities').click();
  await button('Choose for Events only').click();
  await pick('bombay', 'Mumbai');
  await page.getByRole('searchbox', { name: 'Find a city or state' }).fill('');
  await fits('city sheet');
  await shot('city-sheet');
  await page.getByRole('checkbox', { name: /^Chennai/ }).click();
  await page.getByRole('checkbox', { name: /^Muscat/ }).click();
  await button('Close').click();
  await card('Worli book walk').waitFor();
  await card('Maharashtra craft week').waitFor();
  await card('National science day fair').waitFor();
  assert.equal(await card('Marina kite show').count() + await card('Mutrah craft evening').count(), 0, `${name}: no Chennai or Muscat events for Mumbai`);
  assert.ok(!asked.has('kochi') && !asked.has('pune'), `${name}: only chosen cities are downloaded`);
  await fits('events');
  await shot('events-mumbai');

  await tab('Alerts');
  assert.match(await page.locator('.nw-chips').innerText(), /main cities[\s\S]*Chennai[\s\S]*Muscat/, `${name}: Alerts keeps the main cities`);
  await tab('Holidays');
  await page.locator('.ua-tab-view', { hasText: 'Christmas' }).waitFor();
  await fits('holidays');

  await page.reload();
  await page.locator('.nw-plan-btn').first().waitFor({ timeout: 30000 });
  await tab('Events');
  await card('Worli book walk').waitFor();

  missing = 'kochi';
  await button('Change cities').click();
  await pick('kerala', 'Kochi');
  await button('Close').click();
  await page.waitForFunction(() => /Could not check the saved list for Kochi/i.test(document.body.innerText), null, { timeout: 15000 });
  await card('Worli book walk').waitFor();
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
