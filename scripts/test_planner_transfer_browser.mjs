// Drives the built site: plan from Up Ahead, gestures, edit, move, undo, and
// moving a plan between two browsers. Needs a build made with --base /NWv-7/.
//   PLANNER_DIST=dist node scripts/test_planner_transfer_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const PORT = 4197;
const BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const DIST = process.env.PLANNER_DIST || 'dist';
const SHOTS = process.env.PLANNER_SHOTS;
const KEY = 'upAhead_planner';
const NOW = new Date('2026-12-22T08:00:00Z');
const frozen = name => fs.readFile(new URL(`../benchmarks/upahead/snapshot-2026-12-22/${name}`, import.meta.url), 'utf8');
const [feed, offers] = await Promise.all([frozen('up_ahead.json'), frozen('retail_offers.json')]);

const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT),
  '--strictPort', '--base', '/NWv-7/', '--outDir', DIST], { stdio: 'ignore' });
let browser;

async function open(options, { theme, fontSize } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true, timezoneId: 'Asia/Kolkata', ...options });
  await context.addInitScript(([theme, fontSize]) => {
    if (theme && !localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify({ theme, fontSize }));
  }, [theme, fontSize]);
  await context.route('**/*', route => {
    const url = route.request().url();
    if (!url.startsWith(BASE)) return route.fulfill({ status: /\/api\//.test(url) ? 503 : 200, body: '' });
    if (/\/data\/up_ahead\.json/.test(url)) return route.fulfill({ contentType: 'application/json', body: feed });
    if (/\/data\/retail_offers\.json/.test(url)) return route.fulfill({ contentType: 'application/json', body: offers });
    return route.continue();
  });
  const page = await context.newPage();
  await page.clock.install({ time: NOW });
  page.problems = [];
  page.on('pageerror', error => page.problems.push(String(error)));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) page.problems.push(message.text()); });
  page.on('dialog', dialog => { page.problems.push(`Blocking ${dialog.type()}: ${dialog.message()}`); void dialog.dismiss(); });
  page.plan = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) || '{}'), KEY);
  page.count = async () => Object.values(await page.plan()).flat().length;
  page.go = async (route, selector) => { await page.goto(`${BASE}#/${route}`); await page.locator(selector).first().waitFor({ timeout: 30000 }); };
  page.shot = async name => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
  page.toast = text => page.locator('.nw-toast', { hasText: text }).waitFor({ timeout: 5000 });
  return page;
}

// Real touch input, so the browser itself decides between scroll and swipe.
async function touch(page, locator, { dx = 0, dy = 0, hold = 0 } = {}) {
  await locator.scrollIntoViewIfNeeded();
  await locator.evaluate(node => node.scrollIntoView({ block: 'center' }));
  const box = await locator.boundingBox();
  const x = Math.min(Math.max(box.x + box.width / 2 - dx / 2, 40), page.viewportSize().width - 40), y = box.y + Math.min(24, box.height / 2);
  const cdp = await page.context().newCDPSession(page);
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [{ x, y }]);
  if (hold) { await page.clock.runFor(hold); }
  for (let step = 1; step <= 8 && (dx || dy); step++) await send('touchMove', [{ x: x + dx * step / 8, y: y + dy * step / 8 }]);
  await send('touchEnd', []);
  await cdp.detach();
}

// Controls a finger must hit: at least 44px both ways.
const smallControls = page => page.evaluate(() => [...document.querySelectorAll('main button, main select, main summary, main .ua-source-link, main .nw-btn')]
  .filter(node => node.offsetParent && !node.closest('.image-card')).map(node => ({ name: node.textContent.trim().slice(0, 30) || node.ariaLabel, box: node.getBoundingClientRect() }))
  .filter(({ box }) => box.width < 43.5 || box.height < 43.5).map(({ name, box }) => `${name} ${Math.round(box.width)}x${Math.round(box.height)}`));
// Visible text whose contrast with the nearest solid background is below 4.5:1.
const faintText = page => page.evaluate(() => {
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = value => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = value; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data]; };
  const light = ([r, g, b]) => [r, g, b].map(v => v / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const back = node => { for (let at = node; at; at = at.parentElement) { const c = rgba(getComputedStyle(at).backgroundColor); if (c[3] > 250) return c; } return [255, 255, 255]; };
  const found = [];
  for (const node of document.querySelectorAll('main *')) {
    if (!node.offsetParent || node.closest('[aria-hidden="true"], :disabled, option') || ![...node.childNodes].some(child => child.nodeType === 3 && /[a-z]/i.test(child.textContent))) continue;
    const [a, b] = [light(rgba(getComputedStyle(node).color)), light(back(node))].sort((x, y) => y - x);
    if ((a + .05) / (b + .05) < 4.5) found.push(`${node.textContent.trim().slice(0, 40)} (${((a + .05) / (b + .05)).toFixed(1)}) .${node.className || node.tagName}`);
  }
  return [...new Set(found)].slice(0, 12);
});
const TABS = ['Suggested', 'Offers', 'Release', 'Events', 'Alerts', 'Holidays', 'Civics'];
const openTab = (page, tab) => page.locator('.ua-view-toggle button', { hasText: tab }).first().click();
const plannerTab = (page, name) => page.getByRole('tab', { name }).click();
const noOverflow = async (page, label) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${label}: sideways scroll`);
const clean = (page, label) => assert.deepEqual(page.problems, [], label);
const done = label => console.log('PASS:', label);

try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(BASE)).ok) break; } catch { /* starting */ }
    if (attempt === 40) throw Error('Preview did not start');
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  browser = await chromium.launch(process.env.PLANNER_BROWSER_EXECUTABLE
    ? { executablePath: process.env.PLANNER_BROWSER_EXECUTABLE, args: ['--no-sandbox'] } : {});
  const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  // --- Up Ahead: every card type can be planned
  await phone.go('up-ahead', '.nw-plan-btn');
  for (const tab of TABS) {
    await openTab(phone, tab);
    const button = phone.locator('.nw-plan-btn:not([disabled])').first();
    await button.waitFor({ timeout: 10000 });
    const before = await phone.count();
    await button.click();
    if (await phone.getByRole('dialog').count()) await phone.locator('.nw-days__row button').nth(3).click();
    await phone.toast('Planned for');
    assert.equal(await phone.count(), before + 1, `${tab}: Plan button`);
    await noOverflow(phone, tab);
    assert.deepEqual(await smallControls(phone), [], `${tab}: controls under 44px`);
    await phone.locator('.nw-toast__close').click();
  }
  done('Plan button works on all seven tabs');

  // --- Up Ahead gestures
  await openTab(phone, 'Suggested');
  const card = () => phone.locator('.nw-swipe-card:has(.nw-plan-btn:not([disabled]))').first();
  let before = await phone.count();
  await touch(phone, card(), { dy: -160 });
  assert.equal(await phone.count(), before, 'A vertical scroll must not plan');
  await touch(phone, card(), { dx: 40 });
  assert.equal(await phone.count(), before, 'A short swipe must not plan');
  await touch(phone, card(), { dx: 160 });
  await phone.toast('Planned for');
  assert.equal(await phone.count(), before + 1, 'Swipe right plans');
  await phone.locator('.nw-toast').getByRole('button', { name: 'Undo' }).click();
  assert.equal(await phone.count(), before, 'Undo removes it again');
  await touch(phone, card(), { hold: 600 });
  await phone.getByRole('dialog').waitFor();
  await phone.shot('phone-day-choice');
  await phone.locator('.nw-days__row button').nth(4).click();
  await phone.toast('Planned for Sat 26 Dec');
  assert.ok((await phone.plan())['2026-12-26']?.some(item => item.plannerDayChosen || item.eventDateKey === '2026-12-26'), 'Long press plans on the chosen day');
  const hiddenTitle = await card().locator('h3').textContent();
  await touch(phone, card(), { hold: 600 });
  await phone.getByRole('dialog').getByRole('button', { name: /Not interested|Hide|Dismiss/ }).click();
  await phone.toast('Hidden from suggestions');
  assert.equal(await phone.locator('.nw-swipe-card h3', { hasText: hiddenTitle }).count(), 0, 'A dismissed idea disappears');
  await phone.locator('.nw-toast').getByRole('button', { name: 'Undo' }).click();
  await phone.locator('.nw-swipe-card h3', { hasText: hiddenTitle }).first().waitFor();
  done('Swipe, long press, scroll and dismiss on a phone');

  // --- Planner on a phone
  await phone.go('my-planner', '.nw-plan-item');
  const firstTop = await phone.locator('.nw-plan-item').first().evaluate(node => node.getBoundingClientRect().top + window.scrollY);
  assert.ok(firstTop < 700, `First plan item must be on the first screen, found at ${firstTop}px`);
  assert.deepEqual(await smallControls(phone), [], 'Planner controls under 44px');
  await phone.shot('phone-planner');

  await phone.getByRole('button', { name: '+ Add item' }).click();
  await phone.getByLabel('Title').fill('Dentist');
  await phone.getByLabel('Day', { exact: true }).fill('2026-12-24');
  await phone.getByLabel(/^Time/).fill('17:30');
  await phone.getByLabel(/^Place/).fill('Anna Nagar');
  await phone.getByLabel(/^Note/).fill('Bring reports');
  await phone.shot('phone-add');
  await phone.getByRole('button', { name: 'Add item', exact: true }).click();
  await phone.toast('Added to Thu 24 Dec');
  await phone.locator('.nw-week-strip button').nth(2).click();
  const dentist = () => phone.locator('.nw-plan-item', { hasText: 'Dentist' });
  await dentist().waitFor();
  await touch(phone, dentist(), { dx: 160 });
  await phone.toast('Marked as done');
  assert.ok((await phone.plan())['2026-12-24'].find(item => item.title === 'Dentist').plannerDoneAt, 'Swipe right marks done');
  await phone.locator('.nw-toast').getByRole('button', { name: 'Undo' }).click();
  assert.equal((await phone.plan())['2026-12-24'].find(item => item.title === 'Dentist').plannerDoneAt, undefined, 'Undo clears done');
  await touch(phone, dentist(), { dx: -160 });
  const inspector = phone.getByRole('dialog', { name: 'Planner item inspector' });
  await inspector.waitFor();
  await phone.shot('phone-inspector');
  await inspector.locator('.nw-days__row button').nth(3).click();
  await phone.toast('Moved to Fri 25 Dec');
  await phone.locator('.nw-week-strip button').nth(3).click();
  await dentist().locator('.planner-item-inspect-btn').click();
  await inspector.getByRole('button', { name: 'Edit', exact: true }).click();
  await phone.getByLabel(/^Time/).fill('18:15');
  await phone.getByRole('button', { name: 'Save changes' }).click();
  await phone.toast('Changes saved');
  await phone.reload();
  await phone.locator('.nw-week-strip button').nth(3).click();
  await dentist().waitFor();
  assert.match(await dentist().textContent(), /18:15.*Anna Nagar/);
  done('Add, done, move, edit, undo and reload on a phone');

  // --- Planner tabs: ideas for one day, then by type, then the other lists
  await phone.getByRole('button', { name: /ideas? for Fri/ }).click();
  assert.equal(await phone.getByLabel('Day', { exact: true }).inputValue(), '2026-12-25', 'Ideas open on the day that was selected');
  assert.equal(await phone.locator('.nw-ideas__day').count(), 1);
  await phone.getByLabel('Day', { exact: true }).selectOption('all');
  await phone.locator('.nw-choice', { hasText: 'Releases' }).click();
  assert.equal(await phone.locator('.nw-idea').count(), Math.min(10, Number(await phone.locator('.nw-choice[aria-pressed="true"] span').textContent())), 'Only ten ideas at a time');
  assert.deepEqual(await smallControls(phone), [], 'Ideas controls under 44px');
  await noOverflow(phone, 'Ideas');
  await phone.shot('phone-ideas');
  before = await phone.count();
  await touch(phone, phone.locator('.nw-idea').first(), { dx: 160 });
  await phone.toast('Planned for');
  await phone.locator('.nw-toast').getByRole('button', { name: 'Undo' }).click();
  assert.equal(await phone.count(), before, 'A swipe on the Ideas tab plans and can be undone');
  for (const [name, date] of [['Next month', '2027-01-20'], ['Last week', '2026-12-15']]) {
    await phone.getByRole('button', { name: '+ Add item' }).click();
    await phone.getByLabel('Title').fill(name);
    await phone.locator('form').getByLabel('Day', { exact: true }).fill(date);
    await phone.getByRole('button', { name: 'Add item', exact: true }).click();
    await phone.toast('Added to');
  }
  await plannerTab(phone, /Later 1/);
  await phone.locator('.nw-plan-item', { hasText: 'Next month' }).waitFor();
  await noOverflow(phone, 'Later');
  await plannerTab(phone, /History 1/);
  await phone.locator('.nw-plan-item', { hasText: 'Last week' }).waitFor();
  await phone.shot('phone-history');
  await phone.keyboard.press('ArrowRight');
  await phone.locator('.nw-week-strip').waitFor();
  done('Planner tabs show ideas by day and type, later items and history');

  // --- Move the plan to a PC by file and by link
  const phonePlan = await phone.plan();
  const total = await phone.count();
  await phone.getByRole('button', { name: 'Transfer', exact: true }).click();
  const download = phone.waitForEvent('download');
  await phone.getByRole('button', { name: 'Save plan file' }).click();
  const file = await (await download).path();
  await phone.shot('phone-transfer');

  const pc = await open({ viewport: { width: 1440, height: 900 } }, { theme: 'light', fontSize: 18 });
  await pc.go('my-planner', '.nw-board');
  await pc.getByRole('button', { name: 'Transfer', exact: true }).click();
  await pc.getByLabel('Plan file').setInputFiles(file);
  await pc.getByRole('heading', { name: 'Import this plan?' }).waitFor();
  assert.equal(await pc.count(), 0, 'Nothing is saved before the user agrees');
  await pc.shot('pc-import-preview');
  await pc.getByRole('button', { name: `Import ${total} items` }).click();
  await pc.toast(`${total} added`);
  assert.deepEqual(await pc.plan(), phonePlan, 'The PC holds exactly the phone plan');
  await pc.locator('.nw-toast').getByRole('button', { name: 'Undo' }).click();
  assert.equal(await pc.count(), 0, 'Import can be undone');
  done('Plan file moves every item and can be undone');

  const small4 = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  await small4.go('my-planner', '.nw-toolbar');
  await small4.evaluate(([key, plan]) => localStorage.setItem(key, JSON.stringify(plan)), [KEY, Object.fromEntries(Object.entries(phonePlan).slice(0, 2))]);
  await small4.reload();
  await small4.getByRole('button', { name: 'Transfer', exact: true }).click();
  await small4.getByRole('button', { name: 'Create share link' }).click();
  const link = await small4.getByLabel('Share link').inputValue();
  await noOverflow(small4, '360px share sheet');
  const linked = await open({ viewport: { width: 768, height: 1024 } });
  await linked.goto(link);
  await linked.getByRole('heading', { name: 'Import this plan?' }).waitFor();
  assert.ok(!linked.url().includes('import='), 'The plan leaves the address bar once read');
  assert.equal(await linked.count(), 0);
  await linked.getByRole('button', { name: /^Import \d+ item/ }).click();
  await linked.toast('added');
  assert.deepEqual(Object.values(await linked.plan()).flat().map(item => item.title).sort(), Object.values(await small4.plan()).flat().map(item => item.title).sort());
  await noOverflow(linked, '768px planner');
  await linked.shot('tablet-planner');
  done('Share link opens a preview and imports');

  // --- PC: drag and keyboard
  const idea = pc.locator('.nw-ideas .nw-swipe').first();
  const ideaTitle = await idea.locator('.nw-idea__title').textContent();
  await idea.dragTo(pc.locator('[data-planner-day="2026-12-27"]'));
  await pc.toast('Planned for Sun 27 Dec');
  await pc.locator('[data-planner-day="2026-12-27"] .nw-plan-item', { hasText: ideaTitle }).waitFor();
  await pc.locator('[data-planner-day="2026-12-27"] .nw-swipe').first().dragTo(pc.locator('[data-planner-day="2026-12-23"]'));
  await pc.toast('Moved to tomorrow');
  await pc.shot('pc-board-light');
  await pc.locator('.planner-item-inspect-btn').first().focus();
  await pc.keyboard.press('Enter');
  const pcInspector = pc.getByRole('dialog', { name: 'Planner item inspector' });
  await pcInspector.locator('.nw-days__row button').nth(5).focus();
  await pc.keyboard.press('Enter');
  await pc.toast('Moved to Sun 27 Dec');
  await pc.locator('.planner-item-inspect-btn').first().focus();
  await pc.keyboard.press('Delete');
  await pc.toast('Removed from your plan');
  assert.equal(await pc.count(), 0);
  await pc.locator('.nw-toast').getByRole('button', { name: 'Undo' }).click();
  assert.equal(await pc.count(), 1);
  await noOverflow(pc, '1440px planner');
  await pc.go('up-ahead', '.nw-plan-btn');
  done('Drag, keyboard move, delete and undo on a PC');

  // --- Text stays readable in both themes and sizes
  for (const theme of ['light', 'dark']) for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const page = await open({ viewport }, { theme, fontSize: 18 });
    await page.goto(BASE); await page.evaluate(([key, plan]) => localStorage.setItem(key, JSON.stringify(plan)), [KEY, phonePlan]);
    await page.go('my-planner', '.nw-plan-item');
    for (const name of [/Week/, /Ideas/, /Later/, /History/]) {
      await plannerTab(page, name);
      assert.deepEqual(await faintText(page), [], `Planner ${name} ${theme} ${viewport.width}px`);
    }
    await page.go('up-ahead', '.nw-plan-btn');
    for (const tab of TABS) {
      await openTab(page, tab);
      await page.locator('.nw-plan-btn').first().waitFor();
      assert.deepEqual(await faintText(page), [], `${tab} ${theme} ${viewport.width}px`);
      await page.shot(`${theme}-${viewport.width}-${tab}`);
    }
    await page.context().close();
  }
  done('Text contrast is at least 4.5:1 in light and dark');

  // --- Largest text setting still fits the narrowest phone
  const large = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }, { theme: 'light', fontSize: 34 });
  await large.go('my-planner', '.nw-week-strip');
  for (const name of [/Ideas/, /Later/, /History/, /Week/]) {
    await plannerTab(large, name);
    await noOverflow(large, `Largest text at 360px, ${name}`);
  }
  await large.shot('phone-large-text');
  for (const [page, label] of [[phone, 'phone'], [pc, 'PC'], [small4, '360px'], [linked, 'tablet'], [large, 'large text']]) clean(page, label);
  done('No page errors, pop-ups or sideways scroll');
} finally {
  await browser?.close();
  preview.kill();
}
