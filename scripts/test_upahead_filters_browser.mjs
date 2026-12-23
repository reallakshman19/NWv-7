// Drives the saved filters of the Releases, Events, Alerts, Holidays and
// Civics tabs in the built site, on phone, tablet and PC sizes.
//   PLANNER_DIST=dist node scripts/test_upahead_filters_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4202;
const BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const SHOTS = process.env.PLANNER_SHOTS;
const NOW = Date.parse('2026-12-22T08:00:00Z'), HOUR = 3_600_000, DAY = 24 * HOUR;
const item = (title, category, extra = {}) => ({ id: title, title, url: `https://example.org/${encodeURIComponent(title)}`, category, city: 'Delhi', region: 'delhi ncr',
  source: 'Example', sourceUrl: 'https://example.org/', publishedAt: NOW - HOUR, observedAt: NOW - HOUR, dateConfidence: 'exact', displayEligible: true, plannerEligible: true, ...extra });
const event = (title, days, extra) => item(title, 'events', { eventStartAt: NOW + days * DAY, eventEndAt: NOW + days * DAY + 2 * HOUR, expiryAt: NOW + days * DAY + 2 * HOUR, datePrecision: 'time', ...extra });
const film = (id, title, filmLanguage, releaseFormats, platforms = []) => item(title, 'movies', { id: `tmdb-${id}`, city: null, region: 'india', source: 'TMDB', sourceGroup: 'tmdb',
  eventStartAt: Date.parse('2026-12-25T00:00:00+05:30'), eventDateKey: '2026-12-25', datePrecision: 'day', expiryAt: NOW + 18 * DAY, filmLanguage, releaseFormats, platforms });
const warning = (hazard, severity) => item(`${hazard} warning for Delhi`, 'weather_alerts', { sourceGroup: 'ndma-sachet', source: 'NDMA SACHET', hazard, severity,
  occurrenceId: `ndma-sachet:${hazard}:Delhi`, eventStartAt: NOW - HOUR, eventEndAt: NOW + 9 * HOUR, expiryAt: NOW + 9 * HOUR, datePrecision: 'time' });
const notice = (title, extra) => item(title, 'civic', { eventStartAt: NOW - HOUR, expiryAt: NOW + 9 * HOUR, datePrecision: 'time', ...extra });
const items = [
  film(1, 'Alpha', 'ta', ['cinema']), film(2, 'Bravo', 'hi', ['streaming'], ['Netflix']), film(3, 'Charlie', 'ta', ['cinema', 'streaming'], ['Amazon Prime Video']),
  event('Delta jazz concert', 1, { summary: 'Entry is free.' }), event('Echo pottery workshop', 4, { summary: 'Participation fee ₹550.' }), event('Foxtrot book talk', 4),
  warning('Dense Fog', 'Severe'), warning('Heat Wave', 'Moderate'),
  notice('Golf Course Road lane closure', { sourceGroup: 'delhi-traffic', source: 'Delhi Traffic Police' }), notice('Hauz Khas power shutdown'), notice('India Gate water supply interruption'),
];
const snapshot = { schemaVersion: 1, fetchedAt: NOW - 600_000, items, pendingItems: [], acquisitionSummary: { status: 'success', byCategory: {} } };
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT),
  '--strictPort', '--base', '/NWv-7/', '--outDir', process.env.PLANNER_DIST || 'dist'], { stdio: 'ignore' });
let browser;

async function check(name, options, theme) {
  let downloads = 0;
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', ...options });
  await context.addInitScript(theme => { if (!localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify({ theme, upAhead: { locations: ['Delhi'] } })); }, theme);
  await context.route('**/*', route => {
    const url = route.request().url();
    if (!url.startsWith(BASE)) return route.fulfill({ status: /\/api\//.test(url) ? 503 : 200, body: '' });
    if (/\/data\/up_ahead/.test(url)) downloads += 1;
    if (/\/data\/up_ahead\.json/.test(url)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify(snapshot) });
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
  const unfold = async () => {
    const toggle = page.getByRole('button', { name: /^Filters/ });
    await page.locator('.ua-offer-filters').waitFor({ state: 'attached' });
    if (options.isMobile && options.viewport.width < 600) {
      assert.equal(await page.locator('.ua-offer-filters').isVisible(), false, `${name}: filters start folded`);
      await toggle.click();
    }
    await page.locator('.ua-offer-filters').waitFor();
  };
  const open = async tab => { await page.locator('.ua-view-toggle button', { hasText: tab }).first().click({ timeout: 30000 }); await unfold(); };
  const pick = (label, value) => page.getByRole('combobox', { name: label, exact: true }).selectOption(value);
  const clear = () => page.getByRole('button', { name: 'Clear filters' }).click();
  const shows = async (expected, label) => {
    const read = () => page.locator('.ua-tab-view h3').allInnerTexts();
    const first = text => text.trim().split(' ')[0];
    for (let i = 0; i < 40 && (await read()).length !== expected.length; i += 1) await new Promise(done => setTimeout(done, 100));
    assert.deepEqual((await read()).map(first).sort(), [...expected].sort(), `${name}: ${label}`);
  };
  const look = async label => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label}: sideways scroll`);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.ua-offer-filters button, .ua-offer-filters select')]
      .filter(node => node.offsetParent && node.getBoundingClientRect().height < 43.5).map(node => node.textContent)), [], `${name} ${label}: controls under 44px`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${label}.png` });
  };
  const text = () => page.locator('.ua-tab-view').innerText();

  await open('Release');
  await shows(['Alpha', 'Bravo', 'Charlie'], 'every release');
  const before = downloads;
  assert.match(await text(), /not endorsed or certified by TMDB/);
  await pick('Language', 'ta');
  await shows(['Alpha', 'Charlie'], 'Tamil films');
  await pick('Where', 'streaming');
  await shows(['Charlie'], 'streaming Tamil films');
  await pick('Language', 'all'); await pick('Where', 'all'); await pick('Platform', 'netflix');
  await shows(['Bravo'], 'Netflix');
  assert.match(await text(), /1 hidden, now and later: the source does not state a platform/);
  await look('releases');

  await open('Events');
  await shows(['Delta', 'Echo', 'Foxtrot'], 'every event');
  await pick('Type', 'workshops');
  await shows(['Echo'], 'workshops');
  await pick('Type', 'all'); await pick('When', 'weekend');
  await shows(['Echo', 'Foxtrot'], 'this weekend');
  await pick('Price', 'free');
  await shows([], 'free this weekend');
  assert.match(await text(), /Nothing matches these filters/);
  await pick('When', 'all');
  await shows(['Delta'], 'free events');
  await look('events');

  await open('Alerts');
  await shows(['Dense', 'Heat', 'Golf', 'Hauz', 'India'], 'every alert');
  await pick('Minimum severity', 'severe');
  await shows(['Dense'], 'severe alerts');
  assert.match(await text(), /3 hidden: the source does not state an official severity/);
  await pick('Minimum severity', 'all'); await pick('Type', 'heat');
  await shows(['Heat'], 'heat alerts');
  await look('alerts');

  await open('Holidays');
  await page.getByRole('heading', { name: /Christmas/ }).waitFor();
  assert.match(await text(), /Bank holiday in Delhi NCR/);
  await pick('Type', 'public');
  await shows([], 'no public holiday in the next 30 days on the bank list');
  await page.getByRole('button', { name: /^Later/ }).click();
  await shows(['Republic', 'Mahatma'], 'national holidays later; RBI omits Sunday 15 August 2027');
  await look('holidays');

  await open('Civics');
  await shows(['Golf', 'Hauz', 'India'], 'every civic notice');
  for (const [type, expected] of [['power', 'Hauz'], ['water', 'India'], ['traffic', 'Golf']]) { await pick('Type', type); await shows([expected], type); }
  await look('civics');
  assert.equal(downloads, before, `${name}: changing filters downloads nothing`);

  await page.reload();
  await open('Civics');
  await shows(['Golf'], 'the civic choice survives a reload');
  await clear();
  await shows(['Golf', 'Hauz', 'India'], 'cleared');
  await open('Events');
  await shows(['Delta'], 'another tab keeps its own choice');
  assert.deepEqual(problems, [], name);
  console.log('PASS:', name);
  await context.close();
}

try {
  for (let i = 0; i < 100; i += 1) { if (await fetch(BASE).then(response => response.ok, () => false)) break; await new Promise(done => setTimeout(done, 100)); }
  browser = await chromium.launch({ executablePath: process.env.PLANNER_BROWSER_EXECUTABLE || undefined, args: ['--no-sandbox'] });
  const phone = { hasTouch: true, isMobile: true };
  const results = await Promise.allSettled([
    check('phone-360', { viewport: { width: 360, height: 740 }, ...phone }, 'dark'), check('phone-390', { viewport: { width: 390, height: 844 }, ...phone }, 'light'),
    check('tablet-768', { viewport: { width: 768, height: 1024 }, ...phone }, 'light'), check('pc-1440', { viewport: { width: 1440, height: 900 } }, 'dark')]);
  const failures = results.filter(row => row.status === 'rejected');
  for (const row of failures) console.error('FAIL:', row.reason?.message || row.reason);
  process.exitCode = failures.length ? 1 : 0;
} finally {
  await browser?.close();
  preview.kill();
}
