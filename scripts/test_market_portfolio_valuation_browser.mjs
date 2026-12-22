/** Synthetic built-browser check. Run with a local Vite preview server. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.env.MARKET_PREVIEW_URL || 'http://127.0.0.1:4173');

async function waitForServerReady(url, maxWaitMs = 5000) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (res.ok || res.status < 500) return;
    } catch {
      // Server still warming up
    }
    await new Promise((r) => setTimeout(r, 150));
  }
}
const recordedAt = '2026-12-04T09:00:00Z';
const quoteDay = '2026-12-04';
const tx = (instrumentKey, date) =>
  ({ id: instrumentKey + date, instrumentKey, type: 'BUY', quantity: 10, price: 100, fee: 0, date, sequenceIndex: 0, createdAt: recordedAt });
const entry = (asOfDate, price = 120) => ({ asOfDate, price, recordedAt });
const portfolio = (id, name, transactions, manualPriceMarks) =>
  ({ id, name, transactions, manualPriceMarks, createdAt: recordedAt, updatedAt: recordedAt });
const fixture = {
  version: 1, revision: 1, lastModified: recordedAt, activePortfolioId: 'default',
  portfolios: [
    portfolio('default', 'Pre-trade mark', [tx('NSE:INFY', '2026-05-01')], { 'NSE:INFY': entry('2026-04-30') }),
    portfolio('mixed', 'Mixed mark dates', [tx('NSE:INFY', '2026-12-01'), tx('BSE:TCS', '2026-12-01')], {
      'NSE:INFY': entry('2026-12-03'), 'BSE:TCS': entry(quoteDay, 200),
    }),
  ],
};
const browser = await chromium.launch({
  ...(process.env.MARKET_BROWSER_EXECUTABLE ? { executablePath: process.env.MARKET_BROWSER_EXECUTABLE } : {}),
});
try {
  await waitForServerReady(base.href);
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 920 }, serviceWorkers: 'block' });
    try {
      await context.addInitScript(data => {
        const key = 'newsapp.market-portfolio.v1';
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(data));
      }, fixture);
      await context.route('**/*', r => new URL(r.request().url()).origin === base.origin ? r.continue() : r.abort());
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.setFixedTime(new Date(recordedAt));
      await page.goto(new URL('#/market-classic?view=portfolio', base).href, { waitUntil: 'domcontentloaded' });
      const card = page.locator('.portfolio-metric-card').filter({ hasText: 'Current Portfolio Value' });
      const holding = page.getByRole('row').filter({ hasText: 'NSE:INFY' });
      await card.getByText('Unavailable', { exact: true }).waitFor();
      await holding.getByText('Before latest trade', { exact: true }).waitFor();
      await holding.getByRole('button', { name: 'Mark Price', exact: true }).click();
      assert.equal(await page.getByLabel(/As of Date/i).inputValue(), '2026-04-30');
      await page.getByLabel(/As of Date/i).fill(quoteDay);
      await page.getByRole('button', { name: /Save Mark/i }).click();
      await card.getByText('₹1,200.00', { exact: true }).waitFor();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await card.getByText('₹1,200.00', { exact: true }).waitFor();

      await page.getByLabel('Select Portfolio').selectOption('mixed');
      await card.getByText('Unavailable', { exact: true }).waitFor();
      await card.getByText(/Marks use different dates/).waitFor();
      assert.equal(await card.getByText('₹3,200.00', { exact: true }).count(), 0);

      await page.getByLabel('Select Portfolio').selectOption('default');
      await card.getByText('₹1,200.00', { exact: true }).waitFor();
      await page.clock.setFixedTime(new Date('2026-12-10T09:00:00Z'));
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await card.getByText('Unavailable', { exact: true }).waitFor();
      await card.getByText(/Historical value as of 2026-12-04: ₹1,200.00/).waitFor();
      await page.getByText(/Annualized return through 2026-12-04/).waitFor();
      assert.deepEqual(errors, []);
      console.log('PASS Market portfolio valuation: ' + width + 'px');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
