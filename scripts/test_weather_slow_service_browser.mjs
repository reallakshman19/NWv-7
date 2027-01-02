// Weather and Quick Weather while the weather service takes its time: the published forecast shows at once with its
// age, the page stays where it is, and the forecast also stays when the service fails in the end. Needs a build in dist.
// SHOTS=<folder> keeps pictures.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const PORT = 43091, BASE = `http://127.0.0.1:${PORT}/`, SLOW_MS = 9000, MINUTES_OLD = 42, SHOTS = process.env.SHOTS;
const published = JSON.parse(readFileSync('public/data/weather_snapshot.json', 'utf8'));
// The published hours stay as they are; only the clock of the edition is set, so that the age is known.
const stamp = Date.now() - MINUTES_OLD * 60_000;
published.fetchedAt = stamp;
for (const row of Object.values(published)) if (row?.current) row.fetchedAt = stamp;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort', '--base', '/'], { stdio: 'ignore' });
let browser;
try {
  for (let tries = 0; ; tries++) {
    try { if ((await fetch(BASE)).ok) break; } catch { /* not up yet */ }
    if (tries > 80) throw new Error('The preview did not start');
    await new Promise(done => setTimeout(done, 250));
  }
  browser = await chromium.launch({ executablePath: process.env.NW_BROWSER || undefined });
  await Promise.all([{ name: 'small-phone', width: 360, height: 740 }, { name: 'phone', width: 390, height: 844 }, { name: 'pc', width: 1366, height: 900 }].map(async size => {
    const phone = size.width < 600;
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, isMobile: phone, hasTouch: phone, serviceWorkers: 'block' });
    const errors = [];
    await context.route('**/*', async route => {
      const url = route.request().url();
      if (url.includes('api.open-meteo.com')) {
        await new Promise(done => setTimeout(done, SLOW_MS));
        return route.fulfill({ status: 503, body: '' }).catch(() => {});
      }
      if (new URL(url).pathname.endsWith('/data/weather_snapshot.json')) return route.fulfill({ json: published });
      return url.startsWith(BASE) ? route.continue() : route.abort();
    });
    await context.addInitScript(dark => {
      localStorage.setItem('dailyEventAI_settings', JSON.stringify({ fontSize: dark ? 26 : 18, weather: { cities: ['chennai', 'trichy', 'muscat'], activeCity: 'chennai' } }));
      localStorage.setItem('newsapp.diagnostics.visible', 'off');
      window.__moved = 0;
      new PerformanceObserver(list => list.getEntries().forEach(entry => { if (!entry.hadRecentInput && window.__watch) window.__moved += entry.value; })).observe({ type: 'layout-shift' });
    }, phone);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(String(error)));
    const started = Date.now();
    await page.goto(BASE + '#/weather', { waitUntil: 'domcontentloaded' });
    const age = page.locator('.weather-forecast-age');
    await age.getByText(/^Forecast 4[2-4] min old, updating…$/).waitFor({ timeout: SLOW_MS - 1500 });
    const waited = Date.now() - started;
    assert.ok(waited < SLOW_MS - 1000, `${size.name}: the forecast took ${waited} ms`);
    await page.locator('.weather-citywise-content .dw-card').first().waitFor();
    assert.equal(await page.getByText('Loading forecast for selected city…').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `${size.name} scrolls sideways`);
    const box = await age.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= size.width && box.height < 44, `${size.name}: the age does not fit, ${JSON.stringify(box)}`);
    await page.waitForTimeout(600);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/weather-${size.name}.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
    // The service gives up. The forecast stays, its line stops saying that a newer one is coming, and nothing moves.
    await page.evaluate(() => { window.__watch = true; });
    await age.getByText(/^Forecast 4[2-5] min old$/).waitFor({ timeout: 45000 });
    assert.equal(await page.locator('.weather-citywise-content .dw-card').count() > 0, true);
    const moved = await page.evaluate(() => window.__moved);
    assert.ok(moved < 0.05, `${size.name}: the page moved by ${moved}`);
    // Main's weather card tells the age too, on one line.
    const main = await context.newPage();
    await main.goto(BASE + '#/', { waitUntil: 'domcontentloaded' });
    const cardAge = main.locator('[data-quick-weather] .weather-forecast-age').first();
    await cardAge.getByText(/^Forecast 4[2-5] min old, updating…$/).waitFor({ timeout: SLOW_MS - 1500 });
    const line = await main.locator('[data-quick-weather] .qw-city-line').first().boundingBox();
    assert.ok(line.height < 40 && line.x + line.width <= size.width, `${size.name}: Main's age does not fit, ${JSON.stringify(line)}`);
    if (SHOTS) { await cardAge.scrollIntoViewIfNeeded(); await main.screenshot({ path: `${SHOTS}/main-${size.name}.jpg`, type: 'jpeg', quality: 70, scale: 'css' }); }
    assert.deepEqual(errors, []);
    console.log(`PASS ${size.name}: forecast after ${waited} ms, moved ${moved.toFixed(3)}`);
    await context.close();
  }));
} finally { await browser?.close(); server.kill(); }
