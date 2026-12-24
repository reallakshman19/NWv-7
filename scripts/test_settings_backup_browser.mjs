import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const deployed = process.env.SETTINGS_PUBLIC_URL;
const base = deployed || 'http://127.0.0.1:4197/';
const preview = deployed ? null : spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4197', '--strictPort', '--base', '/'
], { stdio: 'inherit' });
const keys = ['dailyEventAI_settings', 'upAhead_planner', 'newsapp.market-portfolio.v1', 'upAhead_hiddenEvents', 'upAhead_watchlist'];
const privateRows = ['{"reserved":[]}', '{"assets":[]}', '["existing-hide"]', '["existing-watch"]'];
let browser;

try {
  for (let attempt = 0; attempt < 40; attempt++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(2500) })).ok) break; } catch { /* Server boot */ }
    if (attempt === 39) throw Error('Settings preview unavailable');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  browser = await chromium.launch({ headless: true, ...(process.env.SETTINGS_BROWSER_EXECUTABLE ? {
    executablePath: process.env.SETTINGS_BROWSER_EXECUTABLE, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  } : {}) });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block', acceptDownloads: true });
    await context.addInitScript(([keys, privateRows]) => {
      if (localStorage.getItem(keys[0]) !== null) return;
      localStorage.setItem(keys[0], JSON.stringify({
        fontSize: 20, theme: 'dark', geminiKey: 'current-gemini-fixture',
        alphaVantageKey: 'current-market-fixture', customFeeds: ['https://example.invalid/?token=current-feed-fixture'],
        weather: { showWind: false, showHumidity: true, activeCity: 'muscat' },
      }));
      for (let i = 1; i < keys.length; i++) localStorage.setItem(keys[i], privateRows[i - 1]);
    }, [keys, privateRows]);
    let settingsPosts = 0;
    await context.route('**/*', async route => {
      const request = route.request();
      if (request.method() === 'POST' && /\/api\/settings/.test(request.url())) settingsPosts++;
      if (/\/api\/settings/.test(request.url())) return route.fulfill({ status: 503 });
      if (!request.url().startsWith(base) || request.method() !== 'GET') return route.fulfill({ status: 503 });
      if (!deployed) return route.continue();
      const response = await fetch(request.url(), { signal: AbortSignal.timeout(15000) });
      return route.fulfill({ status: response.status, contentType: response.headers.get('content-type') || 'application/octet-stream',
        body: Buffer.from(await response.arrayBuffer()) });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(base + '#/more', { waitUntil: 'domcontentloaded' });
    const links = page.getByRole('main').getByRole('link');
    await links.first().waitFor();
    // More opens places inside the pages: nothing twice, and no page that the menu already has.
    const places = nodes => nodes.map(node => node.getAttribute('href').split('#').at(-1));
    const listed = await links.evaluateAll(places);
    const menu = page.locator('.bottom-nav a[data-nav-path]');
    const inMenu = await menu.evaluateAll(places);
    assert.ok(inMenu.includes('/settings') && listed.length > 10, 'More and the menu are filled');
    assert.equal(new Set(listed).size, listed.length);
    assert.deepEqual(listed.filter(place => inMenu.includes(place)), []);
    await page.locator('.bottom-nav a[data-nav-path="/settings"]').first().click();
    await page.getByRole('button', { name: /Advanced/ }).click();
    const backup = page.getByRole('region', { name: 'Settings backup' });
    await backup.getByRole('button', { name: 'Export settings' }).waitFor();
    const readBytes = () => page.evaluate(keys => keys.map(key => localStorage.getItem(key)), keys);
    const before = await readBytes();
    const downloadPromise = page.waitForEvent('download');
    await backup.getByRole('button', { name: 'Export settings' }).click();
    const download = await downloadPromise;
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk));
    const exported = Buffer.concat(chunks).toString();
    assert.equal(JSON.parse(exported).settings.fontSize, 20);
    assert.doesNotMatch(exported, /current-(gemini|market|feed)-fixture|"geminiKey"|"alphaVantageKey"|"hiddenEvents"|"watchlist"|"readingHistory"|"followedTopics"/);
    const field = backup.getByLabel('Preview backup file');
    const select = json => field.setInputFiles({ name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(json) });
    const payload = JSON.stringify({ settings: {
      fontSize: 23, weather: { showWind: true }, geminiKey: 'incoming-private-fixture', theme: 'invalid',
    }, hiddenEvents: ['incoming-private-fixture'], watchlist: [] });
    await select(payload);
    await backup.getByRole('heading', { name: 'Restore preview' }).waitFor();
    assert.match(await backup.innerText(), /Font size: 20 → 23/i);
    assert.match(await backup.innerText(), /Show wind: Off → On/i);
    assert.doesNotMatch(await backup.innerText(), /incoming-private-fixture/);
    assert.deepEqual(await readBytes(), before);
    await backup.getByRole('button', { name: 'Cancel preview' }).click();
    assert.deepEqual(await readBytes(), before);

    await select(payload);
    await backup.getByRole('button', { name: 'Apply changes' }).waitFor();
    await page.evaluate(key => {
      const current = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...current, fontSize: 22, readingHistory: [{ url: 'https://site.invalid/story', timestamp: Date.now() }] }));
    }, keys[0]);
    await backup.getByRole('button', { name: 'Apply changes' }).click();
    await backup.getByText(/Your settings changed after the preview/).waitFor();
    assert.equal(JSON.parse((await readBytes())[0]).fontSize, 22);
    assert.match(await backup.innerText(), /Font size: 22 → 23/i);
    await backup.getByRole('button', { name: 'Apply changes' }).click();
    await backup.getByText('Restored 2 preferences on this device.').waitFor();
    const saved = await readBytes();
    assert.deepEqual(saved.slice(1), privateRows);
    const prefs = JSON.parse(saved[0]);
    assert.equal(prefs.fontSize, 23);
    assert.equal(prefs.theme, 'dark');
    assert.equal(prefs.geminiKey, 'current-gemini-fixture');
    assert.equal(prefs.alphaVantageKey, 'current-market-fixture');
    assert.equal(prefs.weather.activeCity, 'muscat');
    assert.equal(prefs.weather.showWind, true);
    assert.equal(prefs.weather.showHumidity, true);
    assert.equal(prefs.readingHistory.length, 1);

    await select('not valid JSON');
    await backup.getByRole('alert').waitFor();
    assert.equal(await backup.getByRole('button', { name: 'Apply changes' }).count(), 0);
    assert.deepEqual(await readBytes(), saved);
    assert.equal(settingsPosts, 0);
    assert.deepEqual(errors, []);
    console.log(`More routes, secret-free download, preview, cancel, concurrent edits and local restore passed at ${viewport.width}px.`);
    await context.close();
  }
} finally {
  await browser?.close();
  preview?.kill();
}
