// Drives the Release tab of the built site: a postponed film without its old
// date, films before round-ups, and the ManoramaMAX filter, in English and Tamil.
//   PLANNER_DIST=dist node scripts/test_upahead_releases_browser.mjs
// RELEASES_FEED=<up_ahead.json> looks at a published file instead of the small feed below.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const PORT = 4203;
const BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const SHOTS = process.env.PLANNER_SHOTS;
const PUBLISHED = process.env.RELEASES_FEED && JSON.parse(await fs.readFile(process.env.RELEASES_FEED, 'utf8'));
const NOW = PUBLISHED ? PUBLISHED.fetchedAt + 600_000 : Date.parse('2026-12-31T08:00:00Z'), DAY = 86_400_000;
const film = (title, day) => ({ id: title, title, url: `https://example.org/${encodeURIComponent(title)}`, category: 'movies', city: null, region: 'india', source: 'Example',
  sourceUrl: 'https://example.org/', sourceGroup: 'google_news', publishedAt: NOW - DAY, observedAt: NOW - DAY, dateConfidence: 'exact', plannerEligible: true,
  eventStartAt: Date.parse(`${day}T00:00:00Z`), eventDateKey: day, datePrecision: 'day', expiryAt: Date.parse(`${day}T00:00:00Z`) + 14 * DAY });
const POSTPONED = "Asareeri's January 1 release postponed amid censor troubles";
const snapshot = PUBLISHED || { schemaVersion: 1, fetchedAt: NOW - 600_000, pendingItems: [], acquisitionSummary: { status: 'success', byCategory: {} }, items: [
  film('OTT releases this week (Dec 28-Jan 3): New movies and shows on Netflix, JioHotstar and more to watch', '2026-12-28'),
  film('Alias Rukmini OTT Release Date Confirmed: Telugu Movie to Stream on Netflix from 31 December', '2026-12-31'),
  film('Milan OTT Release Date: ManoramaMAX to Stream the Malayalam Movie from January 1', '2027-01-01'), film(POSTPONED, '2027-01-01'),
  film('6 new South Indian movies and OTT series releasing from Dec 28, 2026 to Jan 3, 2027', '2026-12-28'),
  film('Singha Movie Release Date: Tamil Film Arrives on January 29', '2027-01-29'), film('Nikitha to Hit Theatres on 19 February 2027', '2027-02-19')] };
const WORDS = { en: { undated: 'Postponed, no new date', roundups: 'Round-ups' },
  ta: { undated: 'தள்ளிவைப்பு, புதிய தேதி இல்லை', roundups: 'தொகுப்புகள்' } };
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT),
  '--strictPort', '--base', '/NWv-7/', '--outDir', process.env.PLANNER_DIST || 'dist'], { stdio: 'ignore' });
let browser;

async function check(name, options, theme, language = 'en') {
  const words = WORDS[language];
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Muscat', ...options });
  await context.addInitScript(settings => { if (!localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify(settings)); }, { theme, language });
  await context.route('**/*', route => {
    const url = route.request().url();
    if (!url.startsWith(BASE)) return route.fulfill({ status: /\/api\//.test(url) ? 503 : 200, body: '' });
    if (/\/data\/up_ahead\.json/.test(url)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify(snapshot) });
    return /\/data\/up_ahead\//.test(url) ? route.fulfill({ status: 404, body: '' }) : route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.clock.install({ time: new Date(NOW) });
  const problems = [];
  page.on('pageerror', error => problems.push(String(error)));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
  await page.goto(`${BASE}#/up-ahead`);
  await page.locator('.ua-view-toggle button').nth(2).click({ timeout: 30000 });
  const grid = page.locator('.ua-tab-view .masonry-grid');
  await grid.waitFor();
  const read = () => grid.evaluate(node => [...node.children].map(child => (child.matches('h2') ? `# ${child.textContent}`
    : `${child.querySelector('h3').textContent} | ${child.querySelector('.meta__time').lastChild.textContent}`)));
  const count = async () => Number(await page.locator('.ua-horizon button[aria-pressed="true"] .ua-horizon__count').textContent());
  const look = async label => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label}: sideways scroll`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${label}.png` });
  };
  await page.waitForFunction(text => document.querySelector('.masonry-grid')?.innerText.includes(text), PUBLISHED ? words.roundups : words.undated);
  const rows = await read();
  const split = rows.findIndex(row => row.startsWith('# '));
  assert.equal(rows[split], `# ${words.roundups} (${rows.length - split - 1})`, `${name}: heading with its count`);
  assert.equal(rows.length - 1, await count(), `${name}: the tab's count matches its cards`);
  const undated = rows.filter(row => row.endsWith(`| ${words.undated}`));
  assert.ok(PUBLISHED && !undated.length || rows.indexOf(undated[0]) === split - undated.length, `${name}: postponed films follow the dated ones`);
  if (!PUBLISHED) {
    assert.deepEqual(rows.map(row => row.split(' ')[0]), ['Alias', 'Milan', 'Singha', "Asareeri's", '#', '6', 'OTT'], `${name}: order`);
    assert.equal(rows.length - 1, 6);
  }
  await page.locator('.ua-running').scrollIntoViewIfNeeded();
  await look('releases');
  // The planner asks for a day instead of using the one that no longer holds.
  if (!PUBLISHED && language === 'en') {
    await page.locator('.nw-swipe', { hasText: POSTPONED }).locator('.nw-plan-btn').click();
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    if (options.isMobile && options.viewport.width < 600) await page.getByRole('button', { name: /^Filters/ }).click();
    await page.getByRole('combobox', { name: 'Platform', exact: true }).selectOption({ label: 'ManoramaMAX' });
    await page.waitForFunction(() => document.querySelectorAll('.masonry-grid h3').length === 1);
    assert.deepEqual((await read()).map(row => row.split(' ')[0]), ['Milan'], `${name}: ManoramaMAX`);
    await look('manoramamax');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByRole('button', { name: /^Later/ }).click();
    await page.getByRole('heading', { name: /^Nikitha/ }).waitFor();
    assert.equal(await page.locator('.ua-running').count(), 0, `${name}: no empty heading under Later`);
    await page.getByRole('searchbox', { name: 'Search all Up Ahead tabs' }).fill('Asareeri');
    await page.locator('.ua-search-group h3', { hasText: 'Asareeri' }).waitFor();
    assert.match(await page.locator('.ua-search-group').innerText(), /Postponed, no new date/, `${name}: search`);
  }
  assert.deepEqual(problems, [], name);
  console.log('PASS:', name, `${split} films (${undated.length} without a date), ${rows.length - split - 1} round-ups`);
  await context.close();
}

try {
  for (let i = 0; i < 100; i += 1) { if (await fetch(BASE).then(response => response.ok, () => false)) break; await new Promise(done => setTimeout(done, 100)); }
  browser = await chromium.launch({ executablePath: process.env.PLANNER_BROWSER_EXECUTABLE || undefined, args: ['--no-sandbox'] });
  const phone = { hasTouch: true, isMobile: true };
  const results = await Promise.allSettled([
    check('phone-360', { viewport: { width: 360, height: 740 }, ...phone }, 'dark'), check('phone-390', { viewport: { width: 390, height: 844 }, ...phone }, 'light'),
    check('tablet-768', { viewport: { width: 768, height: 1024 }, ...phone }, 'light'), check('pc-1440', { viewport: { width: 1440, height: 900 } }, 'dark'),
    check('phone-390-tamil', { viewport: { width: 390, height: 844 }, ...phone }, 'dark', 'ta'), check('pc-1440-tamil', { viewport: { width: 1440, height: 900 } }, 'light', 'ta')]);
  const failures = results.filter(row => row.status === 'rejected');
  for (const row of failures) console.error('FAIL:', row.reason?.message || row.reason);
  process.exitCode = failures.length ? 1 : 0;
} finally {
  await browser?.close();
  preview.kill();
}
