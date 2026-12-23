// Drives the built site with the frozen 22 Dec feed: one card per event, Now
// and Later, no film gossip, no news under Holidays. Needs a /NWv-7/ build.
//   PLANNER_DIST=dist node scripts/test_upahead_now_later_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const PORT = 4198;
const BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const SHOTS = process.env.PLANNER_SHOTS;
const frozen = name => fs.readFile(new URL(`../benchmarks/upahead/snapshot-2026-12-22/${name}`, import.meta.url), 'utf8');
const [feed, offers, labels] = await Promise.all([frozen('up_ahead.json'), frozen('retail_offers.json'), frozen('labels.json').then(JSON.parse)]);
const titles = ids => ids.map(id => [...JSON.parse(feed).items, ...JSON.parse(feed).pendingItems].find(row => row.id === id).title.replace(/\s+/g, ' '));
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT),
  '--strictPort', '--base', '/NWv-7/', '--outDir', process.env.PLANNER_DIST || 'dist'], { stdio: 'ignore' });
let browser;

async function check(name, options, theme) {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', ...options });
  await context.addInitScript(theme => { if (!localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify({ theme })); }, theme);
  await context.route('**/*', route => {
    const url = route.request().url();
    if (!url.startsWith(BASE)) return route.fulfill({ status: /\/api\//.test(url) ? 503 : 200, body: '' });
    if (/\/data\/up_ahead\.json/.test(url)) return route.fulfill({ contentType: 'application/json', body: feed });
    if (/\/data\/retail_offers\.json/.test(url)) return route.fulfill({ contentType: 'application/json', body: offers });
    return route.continue();
  });
  const page = await context.newPage();
  await page.clock.install({ time: new Date('2026-12-22T08:00:00Z') });
  const problems = [];
  page.on('pageerror', error => problems.push(String(error)));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
  await page.goto(`${BASE}#/up-ahead`);
  await page.locator('.nw-plan-btn').first().waitFor({ timeout: 30000 });
  const tab = label => page.locator('.ua-view-toggle button', { hasText: label }).first().click();
  const later = () => page.locator('.ua-horizon button', { hasText: 'Later' }).click();
  const text = async () => (await page.locator('.ua-tab-view').innerText()).replace(/\s+/g, ' ');
  const fits = async label => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label}: sideways scroll`);
    const small = await page.evaluate(() => [...document.querySelectorAll('.ua-horizon button, .ua-more, .ua-related-listings>summary')]
      .filter(node => node.offsetParent && node.getBoundingClientRect().height < 43.5).map(node => node.textContent));
    assert.deepEqual(small, [], `${name} ${label}: controls under 44px`);
  };
  const shot = async label => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${label}.png` }); };

  await tab('Events');
  // Twenty events at a time; every one stays reachable, and a new period starts short again.
  const cards = page.locator('.ua-tab-view .modern-card');
  const more = page.getByRole('button', { name: /^Show more \(/ });
  const total = Number(await page.locator('.ua-horizon button[aria-pressed="true"] .ua-horizon__count').textContent());
  assert.ok(total > 20, `${name}: the frozen feed needs more than 20 events`);
  assert.equal(await cards.count(), 20, `${name}: first page of events`);
  assert.equal(await more.textContent(), `Show more (${total - 20})`);
  await fits('events');
  await more.scrollIntoViewIfNeeded();
  await shot('events-more');
  await more.click();
  const twentyFirst = cards.nth(20);
  assert.ok(await twentyFirst.evaluate(node => node.contains(document.activeElement)), `${name}: focus moves to the first added event`);
  while (await more.count()) await more.click();
  assert.equal(await cards.count(), total, `${name}: all events can be shown`);
  await page.getByRole('button', { name: 'Show fewer' }).click();
  assert.equal(await cards.count(), 20, `${name}: short again`);
  if (!options.isMobile) {
    const price = page.getByRole('combobox', { name: 'Price', exact: true });
    await more.click();
    await price.selectOption('paid');
    await price.selectOption('all');
    await page.waitForFunction(() => document.querySelectorAll('.ua-tab-view .modern-card').length === 20);
  }
  // New events first; those that began on an earlier day follow under their own heading.
  while (await more.count()) await more.click();
  const running = page.getByRole('heading', { name: /^Already running/ });
  const starts = () => page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.ua-tab-view .modern-card, .ua-running')];
    const split = nodes.findIndex(node => node.matches('.ua-running'));
    const days = nodes.filter(node => !node.matches('.ua-running')).map(node => {
      const label = node.querySelector('.ua-badge').textContent.split(' – ')[0].replace(/^\w+, /, '');
      return Date.parse(`${label} ${/jan/i.test(label) ? 2027 : 2026} UTC`);
    });
    return { split, days };
  });
  const today = Date.parse('22 Dec 2026 UTC');
  const { split, days } = await starts();
  assert.ok(split > 0, `${name}: running events follow the new ones`);
  assert.ok(days.slice(0, split).every((day, i, list) => day >= today && (!i || day >= list[i - 1])), `${name}: new events in date order`);
  assert.ok(days.slice(split).every(day => day < today), `${name}: only events that began earlier under the heading`);
  assert.equal(await running.locator('span').textContent(), `(${total - split})`);
  await running.scrollIntoViewIfNeeded();
  await shot('events-running');
  assert.equal(await page.locator('h3', { hasText: 'AI in Bioinformatics' }).count(), 1, `${name}: one bootcamp card`);
  assert.equal(await page.locator('h3', { hasText: 'UWA India Chennai Campus' }).count(), 2, `${name}: two session days stay apart`);
  await later();
  assert.ok(await cards.count() <= 20, `${name}: Later starts with its first page`);
  while (await more.count()) await more.click();
  const fair = page.locator('.nw-swipe', { has: page.locator('h3', { hasText: 'International Book Fair' }) });
  assert.equal(await fair.count(), 1, `${name}: the Book Fair is one card`);
  await fair.locator('summary', { hasText: '11 listings from 4 sources' }).click();
  assert.equal(await fair.locator('.ua-related-listings li a').count(), 11, `${name}: every source link is kept`);
  await fits('later events');
  await fair.scrollIntoViewIfNeeded();
  await shot('events-later');
  await fair.locator('.nw-plan-btn').click();
  assert.match(await page.locator('.nw-toast').textContent({ timeout: 5000 }), /Planned for Sat,? 16 Jan/, name);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('upAhead_planner'))['2027-01-16'][0]);
  assert.equal(saved.groupedListings, undefined, 'Copies are not stored in the plan');

  await tab('Release');
  const now = await text();
  await shot('releases');
  await fits('releases');
  await later();
  const releases = `${now} ${await text()}`;
  for (const title of titles(labels.filmNewsNotRelease.ids)) assert.ok(!releases.includes(title), `${name}: gossip under Releases: ${title}`);
  assert.ok(/Moonwalk/.test(now) && /Vought Rising/.test(releases), `${name}: real releases, now and later`);

  await tab('Holidays');
  const holidays = await text();
  await later();
  await shot('holidays-later');
  const all = `${holidays} ${await text()}`;
  for (const title of titles(labels.notHoliday.ids)) assert.ok(!all.includes(title.slice(0, 50)), `${name}: news under Holidays: ${title}`);
  assert.ok(/Christmas/.test(holidays) && /Pongal/.test(all), `${name}: real holidays`);
  await fits('holidays');

  await tab('Alerts');
  await fits('alerts');

  // The order is a saved setting.
  await page.goto(`${BASE}#/settings`);
  await page.getByRole('button', { name: /Ranking/ }).first().click();
  await page.getByRole('button', { name: /Up Ahead/ }).last().click();
  const order = page.getByLabel('Order of events');
  assert.equal(await order.inputValue(), 'new', name);
  await order.scrollIntoViewIfNeeded();
  await shot('setting');
  await order.selectOption('start');
  await page.goto(`${BASE}#/up-ahead`);
  await page.reload();
  await page.locator('.nw-plan-btn').first().waitFor({ timeout: 30000 });
  await tab('Events');
  assert.equal(await cards.count(), 20, name);
  assert.equal(await running.count(), 0, `${name}: no heading when sorted by start date`);
  assert.ok((await starts()).days[0] < today, `${name}: the earliest start comes first`);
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
