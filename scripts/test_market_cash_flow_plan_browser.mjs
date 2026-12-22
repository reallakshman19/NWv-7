/** Synthetic browser proof against a local Vite production preview. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.env.MARKET_PREVIEW_URL || 'http://127.0.0.1:4173');
const browser = await chromium.launch({
  ...(process.env.MARKET_BROWSER_EXECUTABLE ? { executablePath: process.env.MARKET_BROWSER_EXECUTABLE } : {}),
});
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 920 }, serviceWorkers: 'block' });
    try {
      await context.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.setFixedTime(new Date('2026-12-04T09:00:00Z'));
      await page.goto(new URL('#/market-classic?view=portfolio', base).href, { waitUntil: 'domcontentloaded' });
      const rawLedger = () => page.evaluate(() => localStorage.getItem('newsapp.market-portfolio.v1'));
      await page.getByRole('button', { name: 'Cash Flow Plan' }).waitFor();
      const originalLedger = await rawLedger();
      assert.ok(originalLedger, 'Portfolio storage established by the existing ledger');
      await page.getByRole('button', { name: 'Cash Flow Plan' }).click();
      await page.getByRole('heading', { name: '12-month cash-flow plan' }).waitFor();
      await page.getByLabel('Opening cash (₹)').fill('100');
      await page.getByLabel('Dec 2026 income').fill('50');
      await page.getByLabel('Dec 2026 expenses').fill('200');
      await page.getByLabel('Feb 2027 income').fill('10');
      await page.getByLabel('Feb 2027 expenses').fill('0');
      const table = page.getByRole('table', { name: 'Monthly cash-flow plan' });
      assert.match(await table.getByRole('row').filter({ hasText: 'Dec 2026' }).innerText(), /-₹50\.00/);
      assert.match(await table.getByRole('row').filter({ hasText: 'Feb 2027' }).innerText(), /₹10\.00\s+—/);
      await page.getByText(/First projected shortfall: Dec 2026/).waitFor();

      await page.getByRole('button', { name: 'Save cash-flow plan' }).click();
      await page.getByRole('status').filter({ hasText: 'Plan saved on this browser.' }).waitFor();
      assert.equal(await rawLedger(), originalLedger);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Cash Flow Plan' }).click();
      assert.equal(await page.getByLabel('Dec 2026 expenses').inputValue(), '200');
      await page.getByLabel('Start month').fill('2027-02');
      assert.equal(await page.getByLabel('Feb 2027 income').inputValue(), '10');
      await page.getByLabel('Start month').fill('2026-12');
      assert.equal(await page.getByLabel('Dec 2026 expenses').inputValue(), '200');
      assert.equal(await rawLedger(), originalLedger);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
      assert.deepEqual(errors, []);
      console.log('PASS Cash Flow Plan: ' + width + 'px');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
