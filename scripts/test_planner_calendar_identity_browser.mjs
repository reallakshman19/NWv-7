import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const deployed = process.env.PLANNER_PUBLIC_URL;
const base = deployed || 'http://127.0.0.1:4196/';
const preview = deployed ? null : spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4196', '--strictPort', '--base', '/'
], { stdio: 'inherit' });
const key = 'upAhead_planner';
const savedDay = '2026-12-06';
const sample = { title: 'Planner calendar replay', description: 'Original planner note',
  id: 'source-1', savedPlanId: 'saved-independent-1', planDate: savedDay,
  eventDateKey: savedDay, eventDate: savedDay, category: 'events', type: 'event' };
const uid = ics => ics.match(/^UID:(.+)$/m)?.[1];
let browser;
try {
  for (let attempt = 0; attempt < 40; attempt++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(18000) })).ok) break; } catch { /* startup */ }
    if (attempt === 39) throw Error('Planner preview unavailable');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  browser = await chromium.launch({ headless: true, ...(process.env.PLANNER_BROWSER_EXECUTABLE ? {
    executablePath: process.env.PLANNER_BROWSER_EXECUTABLE, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  } : {}) });
  const resources = new Map();
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.addInitScript(([key, day, sample]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ [day]: [sample] }));
    }, [key, savedDay, sample]);
    await ctx.route('**/*', async route => {
      const request = route.request();
      const url = request.url();
      if (!url.startsWith(base) || request.method() !== 'GET' || /\/api\//.test(url)) return route.fulfill({ status: 503 });
      if (!deployed) return route.continue();
      if (!resources.has(url)) resources.set(url, fetch(url, { signal: AbortSignal.timeout(35000) }).then(async reply => ({
        status: reply.status, contentType: reply.headers.get('content-type') || 'application/octet-stream',
        body: Buffer.from(await reply.arrayBuffer())
      })).catch(() => ({ status: 503, body: 'Verification network unavailable' })));
      return route.fulfill(await resources.get(url));
    });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date('2026-12-05T08:00:00Z') });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(base + '#/my-planner', { waitUntil: 'domcontentloaded' });
    const readBytes = () => page.evaluate(key => localStorage.getItem(key), key);
    async function download(action) {
      const received = page.waitForEvent('download');
      await action();
      const file = await received;
      const chunks = [];
      for await (const bytes of await file.createReadStream()) chunks.push(Buffer.from(bytes));
      return Buffer.concat(chunks).toString();
    }
    const directButton = page.getByTitle('Add to Calendar', { exact: true });
    await directButton.waitFor({ timeout: 45000 });
    const initialBytes = await readBytes();
    const first = await download(() => directButton.click());
    assert.match(uid(first), /^planner-[0-9a-f]{32}@newsnweather\.local$/);
    assert.match(first, /DTSTART;VALUE=DATE:20261206/);
    await page.getByRole('button', { name: 'Inspect ' + sample.title, exact: true }).click();
    const inspector = page.getByRole('dialog', { name: 'Planner item inspector' });
    const fromInspector = await download(() => inspector.getByRole('button', { name: 'Export calendar', exact: true }).click());
    assert.equal(uid(first), uid(fromInspector));
    assert.match(fromInspector, /BEGIN:VALARM[\s\S]*TRIGGER:-PT6H[\s\S]*END:VALARM/);
    await inspector.getByText('6 pm the evening before').waitFor();
    await page.keyboard.press('Escape');
    await inspector.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Select ' + sample.title, exact: true }).check();
    const bulk = page.locator('[data-planner-bulk-actions]');
    const batch = await download(() => bulk.getByRole('button', { name: 'Export calendar', exact: true }).click());
    assert.equal(uid(first), uid(batch));
    assert.equal(await readBytes(), initialBytes);

    await page.evaluate(([key, day]) => {
      const rows = JSON.parse(localStorage.getItem(key));
      Object.assign(rows[day][0], { title: 'Revised calendar replay', description: 'Reissued notice',
        eventDateKey: '2026-12-07', eventDate: '2026-12-07', link: 'https://example.invalid/new-source' });
      localStorage.setItem(key, JSON.stringify(rows));
    }, [key, savedDay]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText('Revised calendar replay', { exact: true }).waitFor();
    const revisedBeforeExport = await readBytes();
    const revised = await download(() => directButton.click());
    assert.equal(uid(first), uid(revised));
    assert.match(revised, /DTSTART;VALUE=DATE:20261207/);
    assert.doesNotMatch(revised, /saved-independent-1/);
    assert.equal(await readBytes(), revisedBeforeExport);
    assert.deepEqual(errors, []);
    console.log(`Planner quick action, inspector, bulk download, revised date and unchanged storage passed at ${viewport.width}px.`);
    await ctx.close();
  }
} finally {
  await browser?.close();
  preview?.kill();
}
