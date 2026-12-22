import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const deployed = process.env.MARKET_DATED_PUBLIC_URL;
const base = deployed || 'http://127.0.0.1:4195/';
const server = deployed ? null : spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4195', '--strictPort', '--base', '/'
], { stdio: 'inherit' });
const ledgerKey = 'newsapp.market-portfolio.v1';
const planKey = 'newsapp.market-cash-plan.v1';
const before = '2026-12-03';
const latest = '2026-12-04';
const demo = {
  version: 1, revision: 1, activePortfolioId: 'date-test', portfolios: [{
    id: 'date-test', name: 'Test account',
    transactions: [
      { id: 'buy', type: 'BUY', instrumentKey: 'NSE:INFY', date: '2026-11-25', quantity: 10, price: 100, fee: 0 },
      { id: 'sell', type: 'SELL', instrumentKey: 'NSE:INFY', date: latest, quantity: 3, price: 110, fee: 0 },
    ],
    manualPriceMarks: { 'NSE:INFY': { asOfDate: before, price: 120 } },
  }]
};
let browser;
try {
  for (let attempt = 0; attempt < 40; attempt++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(18000) })).ok) break; } catch { /* startup */ }
    if (attempt === 39) throw Error('Market preview unavailable');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  browser = await chromium.launch({ headless: true, ...(process.env.MARKET_DATED_BROWSER_EXECUTABLE ? {
    executablePath: process.env.MARKET_DATED_BROWSER_EXECUTABLE, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  } : {}) });
  const assets = new Map();
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    await context.addInitScript(([ledgerKey, planKey, demo]) => {
      if (!localStorage.getItem(ledgerKey)) localStorage.setItem(ledgerKey, JSON.stringify(demo));
      if (!localStorage.getItem(planKey)) localStorage.setItem(planKey, JSON.stringify({
        version: 1, startMonth: '2026-12', openingCash: '100', entries: { '2027-01': { income: '5', expenses: '0' } }
      }));
    }, [ledgerKey, planKey, demo]);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = request.url();
      if (!url.startsWith(base) || request.method() !== 'GET' || /\/api\//.test(url)) return route.fulfill({ status: 503 });
      if (!deployed) return route.continue();
      if (!assets.has(url)) assets.set(url, fetch(url, { signal: AbortSignal.timeout(35000) }).then(async response => ({
        status: response.status, contentType: response.headers.get('content-type') || 'application/octet-stream',
        body: Buffer.from(await response.arrayBuffer())
      })).catch(() => ({ status: 503, body: 'Verification network unavailable' })));
      return route.fulfill(await assets.get(url));
    });
    const page = await context.newPage();
    await page.clock.install({ time: new Date('2026-12-05T08:00:00Z') });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(base + '#/market-classic?view=portfolio', { waitUntil: 'domcontentloaded' });
    const readLedger = () => page.evaluate(key => localStorage.getItem(key), ledgerKey);
    const panel = page.locator('.portfolio-dated-view');
    await panel.locator('summary').click();
    const date = panel.getByLabel('Valuation date');
    await date.fill(before);
    await panel.getByText('1 of 1 holdings priced').waitFor();
    assert.match(await panel.getByRole('row', { name: /INFY/ }).innerText(), /10.*₹1,200\.00/s);
    await date.fill(latest);
    await panel.getByText('0 of 1 holdings priced').waitFor();
    assert.match(await panel.getByRole('row', { name: /INFY/ }).innerText(), /7.*No usable mark/s);
    await date.fill('2026-11-20');
    await panel.getByText('No open holdings on this date').waitFor();
    assert.equal(await readLedger(), JSON.stringify(demo));

    const openPlan = () => page.getByRole('button', { name: 'Cash Flow Plan', exact: true }).click();
    await openPlan();
    const start = page.getByLabel('Start month');
    const opening = page.getByLabel('Opening cash (₹)');
    assert.equal(await opening.inputValue(), '100');
    await start.fill('2027-01');
    assert.equal(await opening.inputValue(), '');
    await page.getByText(/Balance unavailable from Jan 2027/).waitFor();
    await opening.fill('0');
    await page.getByText(/Balance unavailable from Feb 2027/).waitFor();
    await page.getByRole('button', { name: 'Save cash-flow plan' }).click();
    await page.getByText('Plan saved on this browser.').waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await openPlan();
    assert.equal(await opening.inputValue(), '0');
    await start.fill('2026-12');
    assert.equal(await opening.inputValue(), '100');
    assert.equal(await readLedger(), JSON.stringify(demo));
    assert.deepEqual(errors, []);
    console.log(`Exact-date holdings, no substituted marks, month-bound opening amounts and unchanged ledger passed at ${viewport.width}px.`);
    await context.close();
  }
} finally {
  await browser?.close();
  server?.kill();
}
