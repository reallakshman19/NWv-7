// Drives the built site as two phones and a computer that share one plan. The
// storage service is the real code with a store in memory. Needs two builds
// made with --base /NWv-7/: one as published, and one with
// VITE_SHARED_PLAN_URL=https://plan.example/api/shared-plan
//   SHARED_ON=dist-on SHARED_OFF=dist-off node scripts/test_shared_plan_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { serveSharedPlan } from '../netlify/shared-plan/service.mjs';
import { faintText, smallControls } from './planner_browser_checks.mjs';

const PLAN = 'https://plan.example/api/shared-plan';
const SHOTS = process.env.SHARED_SHOTS;
const NOW = new Date('2026-12-24T08:00:00Z');
const PORTS = { on: 4198, off: 4199 };
const site = side => `http://127.0.0.1:${PORTS[side]}/NWv-7/`;
const servers = [['on', process.env.SHARED_ON || 'dist-on'], ['off', process.env.SHARED_OFF || 'dist']].map(([side, dist]) => spawn(process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORTS[side]), '--strictPort', '--base', '/NWv-7/', '--outDir', dist], { stdio: 'ignore' }));

const kept = new Map();
let edition = 0;
const store = {
  async getWithMetadata(key) { const found = kept.get(key); return found ? { etag: found.etag, data: JSON.parse(found.text) } : null; },
  async setJSON(key, value, { onlyIfMatch, onlyIfNew }) {
    if (onlyIfNew ? kept.has(key) : kept.get(key)?.etag !== onlyIfMatch) return { modified: false };
    const etag = `"v${++edition}"`;
    kept.set(key, { etag, text: JSON.stringify(value) });
    return { modified: true, etag };
  },
  async list() { return { blobs: [...kept.keys()] }; },
};
const sent = [];
let browser;

async function open(side, options = {}, theme) {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Muscat', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ...options });
  if (theme) await context.addInitScript(value => { if (!localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify({ theme: value })); }, theme);
  const page = await context.newPage();
  page.online = true;
  await context.route('**/*', async route => {
    const request = route.request();
    if (request.url() === PLAN) {
      sent.push({ page, body: request.postData() });
      if (!page.online) return route.abort('internetdisconnected');
      const response = await serveSharedPlan(new Request(PLAN, { method: request.method(), headers: { ...request.headers(), origin: new URL(site(side)).origin }, body: request.postData() }), { store, sites: [new URL(site(side)).origin] });
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
    }
    if (!request.url().startsWith(site(side))) return route.fulfill({ status: 200, body: '' });
    return route.continue();
  });
  await page.clock.install({ time: NOW });
  page.problems = [];
  page.on('pageerror', error => page.problems.push(String(error)));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) page.problems.push(message.text()); });
  page.go = async (hash = 'my-planner') => { await page.goto(`${site(side)}#/${hash}`); await page.getByRole('tab', { name: /^Week/ }).waitFor({ timeout: 30000 }); };
  page.button = name => page.getByRole('button', { name, exact: true });
  page.see = text => page.locator('main').getByText(text).first().waitFor({ timeout: 8000 });
  page.gone = text => page.locator('.nw-plan-item', { hasText: text }).waitFor({ state: 'detached', timeout: 8000 });
  page.shot = async name => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
  page.layout = async name => {
    // On a computer the cards use Planner's compact buttons, made for a mouse.
    if (page.viewportSize().width < 768) assert.deepEqual(await smallControls(page), [], `${name}: controls too small`);
    assert.deepEqual(await faintText(page), [], `${name}: text too faint`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${name}: scrolls sideways`);
  };
  return page;
}
// The other device looks again by itself after half a minute.
const wait = page => page.clock.runFor(31_000);
const passed = [];
const check = async (name, work) => { await work(); passed.push(name); };

try {
  for (const side of ['on', 'off']) for (let i = 0; ; i++) { try { if ((await fetch(site(side))).ok) break; } catch { /* starting */ } if (i > 100) throw new Error('no preview'); await new Promise(done => setTimeout(done, 100)); }
  browser = await chromium.launch({ executablePath: process.env.NW_BROWSER || undefined });
  const [amma, ravi, office, live] = await Promise.all([open('on', {}, 'light'), open('on', {}, 'dark'), open('on', { viewport: { width: 1366, height: 900 }, hasTouch: false, isMobile: false }), open('off')]);
  let link;

  await check('switched off: no tab, and an invitation link does nothing', async () => {
    await live.go('my-planner?join=0123456789ABCDEFGHJKMNPQ');
    assert.equal(await live.getByRole('tab').count(), 4);
    assert.equal(await live.getByText(/shared plan/i).count(), 0);
    assert.equal(sent.length, 0);
  });
  await check('start a plan and get a link', async () => {
    await amma.go();
    assert.equal(sent.length, 0, 'nothing is sent before a plan exists');
    await amma.getByRole('tab', { name: /^Shared/ }).click();
    await amma.see(/Plan together with your family/);
    await amma.layout('empty'); await amma.shot('1-empty');
    await amma.button('Start a shared plan').click();
    await amma.getByLabel('Your name (optional)').fill('Amma');
    await amma.button('Start plan').click();
    await amma.getByRole('heading', { name: 'Family plan' }).waitFor();
    await amma.button('Invite').click();
    link = await amma.getByLabel('Link', { exact: true }).inputValue();
    assert.match(link, /#\/my-planner\?join=[0-9A-Z]{24}$/);
    await amma.layout('invite'); await amma.shot('2-invite');
    await amma.button('Close').click();
  });
  await check('open the link on another phone and on a computer', async () => {
    for (const [page, name] of [[ravi, 'Ravi'], [office, 'Office']]) {
      await page.go(link.split('#/')[1]);
      await page.getByLabel('Link or code').waitFor();
      assert.ok(!page.url().includes('join='), 'the code leaves the address bar');
      await page.getByLabel('Your name (optional)').fill(name);
      if (page === ravi) { await page.layout('join'); await page.shot('3-join'); }
      await page.button('Join plan').click();
      await page.getByRole('heading', { name: 'Family plan' }).waitFor();
    }
  });
  const add = async (page, title, time) => {
    await page.button('+ Add item').click();
    await page.getByLabel('Title').fill(title);
    if (time) await page.getByLabel('Time (optional)').fill(time);
    await page.button('Add item').click();
    await page.see(title);
  };
  const act = async (page, title, action) => { await page.locator('.nw-plan-item', { hasText: title }).getByRole('button', { name: `Inspect ${title}` }).click(); await page.getByRole('dialog').getByRole('button', { name: action, exact: true }).click(); };
  await check('an item reaches the others', async () => {
    await add(amma, 'Dentist', '10:00'); await add(ravi, 'Groceries');
    await wait(amma); await wait(ravi); await wait(office);
    for (const page of [amma, ravi, office]) { await page.see('Dentist'); await page.see('Groceries'); await page.see(/added by Amma/); }
    await amma.layout('plan, light'); await ravi.layout('plan, dark'); await office.layout('plan, computer');
    await amma.shot('4-plan-light'); await ravi.shot('5-plan-dark'); await office.shot('6-plan-computer');
  });
  await check('edit, done, move and remove reach the others', async () => {
    await act(ravi, 'Groceries', 'Edit');
    await ravi.getByLabel('Note (optional)').fill('milk and rice');
    await ravi.button('Save changes').click();
    await act(amma, 'Dentist', 'Mark as done');
    await wait(amma); await wait(ravi); await wait(amma);
    await amma.see('milk and rice');
    await ravi.locator('.nw-plan-item--done', { hasText: 'Dentist' }).waitFor();
    await amma.locator('.nw-plan-item', { hasText: 'Dentist' }).getByRole('button', { name: 'Inspect Dentist' }).click();
    await amma.shot('7-item'); await amma.layout('item');
    await amma.button('Tomorrow').click();
    await wait(amma); await wait(office);
    assert.equal(await office.locator('.nw-board__day', { hasText: 'Dentist' }).getAttribute('data-planner-day'), '2026-12-25');
    assert.equal(await office.locator('.nw-plan-item', { hasText: 'Dentist' }).count(), 1);
    await office.locator('.nw-swipe', { hasText: 'Dentist' }).dragTo(office.locator('[data-planner-day="2026-12-27"]'));
    await wait(office); await wait(ravi);
    await office.locator('[data-planner-day="2026-12-27"] .nw-plan-item', { hasText: 'Dentist' }).waitFor();
    await ravi.getByRole('button', { name: /27 Dec, 1 item$/ }).waitFor();
    await act(office, 'Groceries', 'Remove for everyone');
    await wait(office); await wait(ravi); await wait(amma);
    await ravi.gone('Groceries'); await amma.gone('Groceries');
  });
  await check('put a removed item back from another phone', async () => {
    await ravi.button('Options').click();
    await ravi.layout('options'); await ravi.shot('8-options');
    await ravi.button('Put back Groceries').click();
    await ravi.button('Close').click();
    await wait(ravi); await wait(amma);
    await amma.see('Groceries');
  });
  await check('work without a connection, then send', async () => {
    ravi.online = false;
    await add(ravi, 'School fees');
    await ravi.see(/Not connected.*sent when you are back/);
    await ravi.shot('9-offline');
    ravi.online = true;
    await ravi.button('Check for changes').click();
    await ravi.see(/Up to date/);
    await wait(amma);
    await amma.see('School fees');
  });
  await check('an own item stays private until it is copied on purpose', async () => {
    await amma.getByRole('tab', { name: /^Week/ }).click();
    await amma.button('+ Add item').click();
    await amma.getByLabel('Title').fill('Private visit');
    await amma.getByLabel('Note (optional)').fill('bring papers');
    await amma.button('Add item').click();
    await amma.see('Private visit');
    await amma.getByRole('button', { name: 'Inspect Private visit' }).click();
    await amma.button('Copy to shared plan').click();
    await amma.see(/Everyone with the link will see these details/);
    await amma.shot('10-copy');
    assert.equal(await amma.getByLabel('Note (optional)').inputValue(), 'bring papers');
    await amma.getByLabel('Note (optional)').fill('');
    await amma.button('Add to shared plan').click();
    await wait(amma); await wait(ravi);
    await ravi.see('Private visit');
    assert.equal(await ravi.getByText('bring papers').count(), 0);
    await amma.getByRole('tab', { name: /^Week/ }).click();
    await amma.see('bring papers');
    await amma.getByRole('tab', { name: /^Shared/ }).click();
  });
  await check('change the link: others need the new one', async () => {
    await amma.button('Options').click();
    await amma.button('Change the link').click();
    await amma.button('Change link').click();
    const next = await amma.getByLabel('Link', { exact: true }).inputValue();
    assert.notEqual(next, link);
    await amma.button('Close').click();
    await wait(ravi);
    await ravi.see(/closed, or its link was changed/);
    await ravi.layout('closed'); await ravi.shot('11-closed');
    await ravi.button('Enter the new link').click();
    await ravi.getByLabel('Link or code').fill(next);
    await ravi.button('Join plan').click();
    await ravi.see('School fees');
    await wait(office);
    await office.see(/closed, or its link was changed/);
  });
  await check('the plan survives a reload, and only scrambled text was sent', async () => {
    await ravi.go();
    await ravi.getByRole('tab', { name: /^Shared/ }).click();
    await ravi.see('School fees');
    assert.ok(sent.length > 20);
    for (const { body } of sent) assert.doesNotMatch(body, /Dentist|Groceries|School|Private|Amma|Ravi|Family/);
    const code = link.split('join=')[1];
    for (const { body } of sent) assert.ok(!body.includes(code));
  });
  await check('five tabs fit side by side on a narrow phone', async () => {
    await ravi.setViewportSize({ width: 360, height: 740 });
    // Two-digit counts everywhere, as after some months of use.
    const boxes = await ravi.evaluate(() => { for (const count of document.querySelectorAll('.nw-tabs__count')) count.textContent = '94';
      return [...document.querySelectorAll('.nw-tabs button')].map(tab => { const range = document.createRange(); range.selectNodeContents(tab); const { left, right, height } = range.getBoundingClientRect(); return { left, right, height }; }); });
    assert.equal(boxes.length, 5);
    await ravi.shot('12-narrow');
    boxes.forEach((box, i) => { assert.ok(box.left >= (boxes[i - 1]?.right ?? 0) + 3 && box.right <= 360, `tab ${i} touches: ${JSON.stringify(boxes)}`); });
  });
  await check('an unused, hidden or unshared page stays quiet', async () => {
    await amma.getByRole('tab', { name: /^Week/ }).click();
    await amma.waitForTimeout(300);
    const before = sent.filter(entry => entry.page === amma).length;
    await amma.clock.runFor(120_000);
    assert.equal(sent.filter(entry => entry.page === amma).length, before);
  });
  for (const page of [amma, ravi, office, live]) assert.deepEqual(page.problems, []);
  console.log(passed.map(name => `ok  ${name}`).join('\n'));
} catch (error) {
  console.log(passed.map(name => `ok  ${name}`).join('\n'));
  throw error;
} finally {
  await browser?.close();
  for (const server of servers) server.kill();
}
