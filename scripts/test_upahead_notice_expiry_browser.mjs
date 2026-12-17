import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Pass an exact archived public snapshot and an independently started Vite app.
const [, , path, base, expectedStale = '0'] = process.argv;
const fixture = JSON.parse(await readFile(new URL('../benchmarks/upahead/notice-expiry/published-dec17.json', import.meta.url)));
const bytes = await readFile(path);
assert.equal(createHash('sha256').update(bytes).digest('hex'), fixture.snapshotSha256);
const snapshot = JSON.parse(bytes);
const stale = fixture.rows[0].title;
const current = fixture.rows[2].title;
const safety = fixture.rows[4].title;
const browser = await chromium.launch({
  ...(process.env.UPAHEAD_CHROME_PATH ? { executablePath: process.env.UPAHEAD_CHROME_PATH } : {}),
});
try {
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'Asia/Muscat', serviceWorkers: 'block' });
    let loaded = 0;
    await ctx.route(/\/data\/up_ahead\.json(?:\?|$)/, route => {
      loaded++;
      return route.fulfill({ contentType: 'application/json', body: bytes, headers: { 'access-control-allow-origin': '*' } });
    });
    // Isolate the legacy fallback reader. This fixture is not a replay of the
    // separate official city bulletins, whose structured window is unchanged.
    await ctx.route(/\/data\/civic\//, route => route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }));
    const page = await ctx.newPage();
    const planner = JSON.stringify({ '2026-12-03': [{ id: 'manual', title: 'User-saved reminder', eventDateKey: '2026-12-03' }] });
    await page.addInitScript(value => localStorage.setItem('upAhead_planner', value), planner);
    await page.clock.setFixedTime(new Date(snapshot.fetchedAt));
    await page.goto(new URL('/#/up-ahead', base).href, { waitUntil: 'domcontentloaded' });
    async function tab(label, counts) {
      await page.getByTitle(label, { exact: true }).click({ timeout: 30_000 });
      const card = title => page.locator('.ua-tab-view').getByRole('heading', { name: title, exact: true });
      await card(current).first().waitFor({ timeout: 30_000 });
      assert.equal(await card(stale).count(), counts[0], label + ' expired cards');
      assert.equal(await card(current).count(), counts[1], label + ' current cards');
      assert.equal(await card(safety).count(), counts[2], label + ' safety cards');
    }
    await tab('Alerts', [Number(expectedStale), 2, 1]);
    await tab('Civics', [Number(expectedStale) / 2, 1, 0]);
    assert.ok(loaded > 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('upAhead_planner')), planner);
    console.log(JSON.stringify({ width, alertsExpired: Number(expectedStale), civicsExpired: Number(expectedStale) / 2,
      currentAlerts: 2, currentCivics: 1, safetyAlerts: 1, plannerBytesUnchanged: true }));
    await ctx.close();
  }
} finally {
  await browser.close();
}
