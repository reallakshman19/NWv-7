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
    await context.addInitScript(() => localStorage.setItem('nw7.market-saved-funds.v1', JSON.stringify(['125497'])));
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.clock.setFixedTime(now);
    const crossOrigin = [];
    const errors = [];
    let loadHistory = 0;
    let providerUp = true;
    let historyUp = false;
    let fundUp = true;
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
      if (url.hostname === 'api.mfapi.in') {
        if (fundUp && url.pathname === '/mf/125497/latest') {
          return route.fulfill({ json: { status: 'SUCCESS', meta: {
            scheme_code: 125497, scheme_name: 'Fixture Fund - Direct Growth'
          }, data: [{ date: '03-12-2026', nav: '92.50' }] } });
        }
        return route.fulfill({ status: 503 });
      }
      return route.abort('blockedbyclient');
    });

    try {
      await page.goto(marketUrl, { waitUntil: 'domcontentloaded' });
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

      const group = page.getByRole('group', { name: 'Market pulse group' });
      const compactPulse = await group.isVisible();
      if (compactPulse) await group.getByRole('button', { name: 'India indices', exact: true }).click();
      const benchmarks = [
        ['NIFTY 50', 'NSE', '/market-data/live-market-indices'],
        ['SENSEX', 'BSE', '/indices-details/code/16'],
        ['NIFTY BANK', 'NSE', '/market-data/live-market-indices'],
        ['BSE 500', 'BSE', '/indices-details/code/17/'],
      ];
      assert.equal(await page.getByRole('button', { name: /Quote unavailable/ }).count(), 4);
      for (const [name, exchange, path] of benchmarks) {
        const card = page.getByRole('button', { name: new RegExp('^' + name + '.*Quote unavailable') });
        await card.click();
        const trend = page.getByRole('region', { name: name + ' trend', exact: true });
        await trend.getByText('No dated price history is available to plot for this index.').waitFor();
        assert.equal(await card.getAttribute('aria-pressed'), 'true');
        assert.equal(await trend.getByRole('img').count(), 0);
        const link = await trend.getByRole('link', { name: new RegExp('Official ' + exchange + ' reference') }).getAttribute('href');
        assert.equal(new URL(link).pathname, path);
        if (exchange === 'BSE') await trend.getByRole('button', { name: 'Open provider board in Indices' }).waitFor();
      }
      const changeCsv = (index, content) => page.getByLabel('Import ' + index + ' history (CSV)')
        .setInputFiles({ name: 'fixture-closes.csv', mimeType: 'text/csv', buffer: Buffer.from(content) });
      const niftyCsv = 'instrument_id,date,close\nINDEX:NSE:NIFTY50,2026-12-03,25123.45678000\nINDEX:NSE:NIFTY50,2026-12-01,25000.00';
      const sensexCsv = 'instrument_id,date,close\nINDEX:BSE:SENSEX,2026-12-01,81000\nINDEX:BSE:SENSEX,2026-12-02,81100';
      await page.getByRole('button', { name: /^NIFTY 50.*Quote unavailable/ }).click();
      await changeCsv('NIFTY 50', niftyCsv);
      let trend = page.getByRole('region', { name: 'NIFTY 50 trend', exact: true });
      await trend.getByRole('img', { name: /NIFTY 50: 2 imported closing levels/ }).waitFor();
      await trend.getByText('View exact closes').click();
      assert.deepEqual(await trend.getByRole('cell').allTextContents(), ['2026-12-01', '25000.00', '2026-12-03', '25123.45678000']);
      const nifty = page.getByRole('button', { name: /^NIFTY 50.*Imported close/ });
      assert.equal(await nifty.locator('time').getAttribute('datetime'), '2026-12-03');
      await changeCsv('NIFTY 50', sensexCsv);
      assert.match(await trend.getByRole('alert').innerText(), /index must be INDEX:NSE:NIFTY50.*previous history/);
      await trend.getByRole('img').waitFor();
      await page.getByRole('button', { name: /^SENSEX.*Quote unavailable/ }).click();
      trend = page.getByRole('region', { name: 'SENSEX trend', exact: true });
      const downloadTemplate = trend.getByRole('link', { name: 'Download CSV template' });
      assert.equal(await downloadTemplate.getAttribute('download'), 'sensex-history-template.csv');
      assert.equal(decodeURIComponent((await downloadTemplate.getAttribute('href')).split(',').slice(1).join(',')),
        'instrument_id,date,close\r\nINDEX:BSE:SENSEX,,\r\nINDEX:BSE:SENSEX,,');
      await changeCsv('SENSEX', 'Unrelated,Last price,Trading day\n"sector, ignored",81100,02/12/2026\nignore,81000,01/12/2026');
      await trend.getByLabel('Date column').selectOption('2');
      await trend.getByLabel('Close column').selectOption('1');
      await trend.getByLabel('Date format').selectOption('dmy');
      await trend.getByRole('button', { name: 'Import for SENSEX' }).click();
      await trend.getByRole('img').waitFor();
      await trend.getByRole('button', { name: 'Clear imported history' }).click();
      assert.equal(await trend.getByRole('img').count(), 0);
      await changeCsv('SENSEX', sensexCsv);
      await trend.getByRole('img').waitFor();
      const remember = trend.getByRole('checkbox', { name: 'Remember on this device' });
      assert.equal(await remember.isChecked(), false);
      await remember.check();
      assert.equal(await remember.isChecked(), true);
      await nifty.click();
      await page.getByRole('img', { name: /NIFTY 50: 2 imported closing levels/ }).waitFor();
      assert.equal(await page.locator('.market-today').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      const persisted = await page.evaluate(() => Object.values(localStorage).join(' '));
      assert.doesNotMatch(persisted, /25123\.45678|fixture-closes/);
      assert.equal(await page.locator('iframe').count(), 0);
      assert.ok(!crossOrigin.some(url => /tradingview|finance\.yahoo\.com|nseindia\.com\/api|bseindia\.com\/api/i.test(url)));
      if (compactPulse) await group.getByRole('button', { name: 'Currencies', exact: true }).click();
      else await page.getByRole('button', { name: 'Show USD/INR trend' }).click();
      await page.getByRole('img', { name: /USD to INR: 3 daily reference points/ }).waitFor();
      assert.equal(loadHistory, 2, 'Returning to FX must not reload history');


      await page.getByRole('button', { name: 'Data status', exact: true }).click();
      await page.getByRole('dialog', { name: 'Market data status' }).waitFor();
      assert.equal(await page.getByRole('dialog').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
      await page.getByRole('button', { name: 'Close details' }).click();
      assert.equal(await page.locator('.market-today').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);

      await page.getByRole('button', { name: 'Manage', exact: true }).click();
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
      if (compactPulse) await group.getByRole('button', { name: 'India indices', exact: true }).click();
      await page.getByRole('button', { name: /^NIFTY 50.*Quote unavailable/ }).waitFor();
      const rememberedSensex = page.getByRole('button', { name: /^SENSEX.*Imported close/ });
      await rememberedSensex.click();
      const restoredTrend = page.getByRole('region', { name: 'SENSEX trend', exact: true });
      await restoredTrend.getByRole('img').waitFor();
      await restoredTrend.getByRole('checkbox', { name: 'Remember on this device' }).uncheck();
      await restoredTrend.getByRole('img').waitFor();
      await page.reload({ waitUntil: 'domcontentloaded' });
      if (compactPulse) await group.getByRole('button', { name: 'India indices', exact: true }).click();
      await page.getByRole('button', { name: /^SENSEX.*Quote unavailable/ }).waitFor();
      await page.goto(previewUrl, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'Market Today', exact: true }).waitFor();
      await page.waitForURL(/#\/markets\?view=overview$/);
      assert.equal(await page.getByRole('button', { name: /Classic Market|Try Market Today/ }).count(), 0);
      await page.goto(new URL('#/markets?view=funds', base).href, { waitUntil: 'domcontentloaded' });
      await page.getByText('Quick NAV lookup', { exact: true }).click();
      const lookup = page.locator('.md3-fund-search');
      await lookup.getByRole('textbox', { name: 'Scheme name or code' }).fill('125497');
      await lookup.getByRole('button', { name: 'Search funds' }).click();
      await lookup.getByText(/Latest reported NAV/).waitFor();
      const savedNav = page.getByRole('row').filter({ hasText: 'Fixture Fund' });
      await savedNav.getByText(/Latest reported NAV/).waitFor();
      assert.equal(await lookup.locator('time').getAttribute('datetime'), '2026-12-03');
      assert.equal(await savedNav.locator('time').getAttribute('datetime'), '2026-12-03');
      fundUp = false;
      await lookup.getByRole('button', { name: 'Refresh NAV' }).click();
      await lookup.getByText('NAV check failed', { exact: true }).waitFor();
      await lookup.getByText(/92.50 · Last verified NAV/).waitFor();
      await savedNav.getByText(/Last verified NAV · NAV check failed/).waitFor();
      assert.equal(await lookup.locator('time').getAttribute('datetime'), '2026-12-03');
      assert.equal(await savedNav.locator('time').getAttribute('datetime'), '2026-12-03');
      assert.deepEqual(errors, []);
      console.log('PASS Market Today: ' + width + 'px');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
