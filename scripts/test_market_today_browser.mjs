/** Fixture-driven production-build test. Run with a local Vite preview server. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.env.MARKET_PREVIEW_URL || 'http://127.0.0.1:4173');
const marketUrl = new URL('#/markets', base).href;
const previewUrl = new URL('#/markets?view=overview&preview=today', base).href;
const now = new Date('2026-12-04T10:00:00Z');
const dated = (date, rate, currency = 'USD') => ({ date, rate, base: currency, quote: 'INR' });
const browser = await chromium.launch({
  ...(process.env.MARKET_BROWSER_EXECUTABLE ? { executablePath: process.env.MARKET_BROWSER_EXECUTABLE } : {})
});

try {
  for (const width of [1440, 390, 360]) {
    const context = await browser.newContext({
      viewport: { width, height: 920 }, serviceWorkers: 'block',
      ...(width < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : {})
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.clock.setFixedTime(now);
    const crossOrigin = [];
    const errors = [];
    let loadHistory = 0;
    let providerUp = true;
    let historyUp = false;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === base.origin) return route.continue();
      crossOrigin.push(url.href);
      const fx = /^\/v2\/rate\/(usd|eur|gbp)\/inr$/.exec(url.pathname);
      if (providerUp && url.hostname === 'api.frankfurter.dev' && fx) {
        return route.fulfill({ json: dated('2026-12-03', { usd: 88.42, eur: 102.6, gbp: 116.5 }[fx[1]], fx[1].toUpperCase()) });
      }
      if (url.hostname === 'api.frankfurter.dev' && url.pathname === '/v2/rates') {
        loadHistory++;
        if (historyUp) return route.fulfill({ json: [dated('2026-12-01', 88.15), dated('2026-12-02', 88.27), dated('2026-12-03', 88.42)] });
      }
      return route.abort('blockedbyclient');
    });

    try {
      await page.goto(previewUrl, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'Market Today', exact: true }).waitFor();
      const usd = page.getByRole('button', { name: /^USD\/INR/ });
      const omr = page.getByRole('button', { name: /^OMR\/INR/ });
      await usd.getByText('88.42', { exact: true }).waitFor();
      await omr.getByText(/Peg estimate/).waitFor();
      assert.equal(await page.locator('iframe').count(), 0);
      assert.equal(loadHistory, 0, 'Opening Today must not load history');
      assert.ok(!crossOrigin.some(url => /tradingview|finance\.yahoo\.com|nseindia\.com\/api|bseindia\.com\/api/i.test(url)));

      await usd.click();
      await page.getByRole('dialog', { name: 'USD/INR' }).waitFor();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
      assert.equal(await usd.evaluate(node => node === document.activeElement), true);

      providerUp = false;
      await usd.click();
      await page.getByRole('button', { name: 'Check this rate' }).click();
      await page.getByText('The last check failed.', { exact: false }).waitFor();
      await page.getByRole('dialog').getByText('88.42', { exact: true }).waitFor();
      assert.match(await page.getByRole('dialog').innerText(), /Last available.*2026-12-03/s);
      await page.getByRole('button', { name: 'Close details' }).click();

      await page.getByRole('button', { name: 'Load 30-day history' }).click();
      await page.getByText('USD/INR history could not be loaded.').waitFor();
      historyUp = true;
      await page.getByRole('button', { name: 'Retry history' }).click();
      await page.getByRole('img', { name: /USD to INR: 3 daily reference points/ }).waitFor();
      assert.equal(loadHistory, 2);
      if (process.env.MARKET_SCREENSHOT_DIR) {
        await page.screenshot({ path: process.env.MARKET_SCREENSHOT_DIR + '/market-today-' + width + '.png', fullPage: true });
      }
      await page.getByText('View exact rates').click();
      assert.equal(await page.getByRole('table').getByRole('row').count(), 4);

      await page.getByRole('button', { name: 'Data status', exact: true }).click();
      await page.getByRole('dialog', { name: 'Market data status' }).waitFor();
      assert.equal(await page.getByRole('dialog').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
      await page.getByRole('button', { name: 'Close details' }).click();
      assert.equal(await page.locator('.market-today').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);

      await page.getByRole('button', { name: 'Watchlist', exact: true }).click();
      await page.getByRole('button', { name: 'Add INFY to watchlist' }).click();
      assert.match(page.url(), /view=equity/);
      assert.doesNotMatch(page.url(), /preview=/);
      await page.goBack();
      await page.getByRole('heading', { name: 'Market Today', exact: true }).waitFor();
      const saved = page.getByRole('button', { name: /INFY.*Quote unavailable/ });
      await saved.click();
      await page.getByText('No qualified NSE quote for this saved symbol.').waitFor();
      await page.getByRole('button', { name: 'Close details' }).click();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await saved.waitFor();
      await page.getByRole('button', { name: 'Classic Market' }).click();
      await page.getByRole('heading', { name: 'Markets', exact: true }).waitFor();
      assert.doesNotMatch(page.url(), /preview=/);
      await page.goto(marketUrl, { waitUntil: 'domcontentloaded' });
      const entry = page.getByRole('button', { name: 'Try Market Today' });
      await entry.waitFor();
      assert.equal(await page.getByRole('heading', { name: 'Market Today', exact: true }).count(), 0);
      await entry.click();
      await page.getByRole('heading', { name: 'Market Today', exact: true }).waitFor();
      assert.deepEqual(errors, []);
      console.log('PASS Today preview: ' + width + 'px');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
