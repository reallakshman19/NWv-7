/** Fixture-driven production-build test. Run with a local Vite preview server. */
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
const marketUrl = new URL('#/markets', base).href;
const previewUrl = new URL('#/markets?view=overview&preview=today', base).href;
const now = new Date('2026-12-04T10:00:00Z');
const dated = (date, rate, currency = 'USD') => ({ date, rate, base: currency, quote: 'INR' });
const browser = await chromium.launch({
  ...(process.env.MARKET_BROWSER_EXECUTABLE ? { executablePath: process.env.MARKET_BROWSER_EXECUTABLE } : {})
});

try {
  await waitForServerReady(base.href);
  for (const width of [1440, 390, 360]) {
    const context = await browser.newContext({
      viewport: { width, height: 920 }, serviceWorkers: 'block',
      ...(width < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : {})
    });
    await context.addInitScript(() => {
      if (window.top === window) localStorage.setItem('nw7.market-saved-funds.v1', JSON.stringify(['125497']));
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.clock.setFixedTime(now);
    const crossOrigin = [];
    const errors = [];
    let loadHistory = 0;
    let providerUp = true;
    let historyUp = false;
    let fundUp = true;
    let releaseBseScript = null;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === base.origin) return route.continue();
      crossOrigin.push(url.href);
      if (url.href === 'https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js') {
        // Freeze only the synthetic BSE failure until the test checks its wrapper,
        // so racey event ordering cannot turn a valid failure into a missing iframe.
        await new Promise(resolve => { releaseBseScript = resolve; });
        return route.abort('blockedbyclient');
      }
      if (url.hostname === 'www.plenitude.co.in' && url.pathname.startsWith('/embed/')) {
        return route.fulfill({ contentType: 'text/html', body: '<h2>Fixture NSE reference</h2><p>NIFTY 50 25,000.00</p><p>NIFTY BANK 60,000.00</p>' });
      }
      if (url.hostname === 'api.gold-api.com') {
        if (url.pathname === '/price/XAU') {
          return route.fulfill({ json: { name: 'Gold', symbol: 'XAU', price: 2650, currency: 'USD', updatedAt: '2026-12-04T09:59:30Z' } });
        }
        if (url.pathname === '/price/XAG') {
          return route.fulfill({ json: { name: 'Silver', symbol: 'XAG', price: 31.5, currency: 'USD', updatedAt: '2026-12-04T09:59:30Z' } });
        }
      }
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
      assert.equal(await page.locator('iframe[src*="tradingview"]').count(), 0);
      assert.equal(await page.locator('iframe').count(), 0);
      assert.ok(!crossOrigin.some(url => /plenitude[.]co[.]in|api[.]gold-api[.]com|api[.]mfapi[.]in/i.test(url)));
      await page.getByRole('button', { name: 'Live Feeds: Off', exact: true }).click();
      assert.equal(await page.locator('iframe').count(), 1);
      assert.equal(
        await page.locator('iframe').getAttribute('title'),
        'India benchmark index quotes from Plenitude Connect'
      );
      if (!(await page.getByRole('group', { name: 'Market pulse group' }).isVisible())) {
        const inlineQuoted = page.frameLocator('iframe[title="India benchmark index quotes from Plenitude Connect"]');
        await inlineQuoted.getByText('NIFTY 50 25,000.00', { exact: true }).waitFor();
        await inlineQuoted.getByText('NIFTY BANK 60,000.00', { exact: true }).waitFor();
      }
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
        ['NIFTY 50', 'NSE', '/market-data/advanced-charting', null],
        ['SENSEX', 'BSE', '/indices-details/code/16', 'BSE:SENSEX', 'Factsheet_BSESENSEX_Jan2025.pdf', '31 Jan 2025'],
        ['NIFTY BANK', 'NSE', '/market-data/advanced-charting', null],
        ['BSE 500', 'BSE', '/indices-details/code/17/', 'BSE:BSE500', 'Factsheet_BSE500_Sep2025.pdf', '30 Sep 2025'],
      ];
      for (const [name, exchange, path, symbol, factsheet, asOf] of benchmarks) {
        // Ensure Live Feeds is opted out so each benchmark verifies explicit click-to-load consent
        const toggleBtn = page.getByRole('button', { name: /^Live Feeds:/ });
        if ((await toggleBtn.getAttribute('aria-pressed')) === 'true') {
          await toggleBtn.click();
        }
        const card = page.getByRole('button', { name: new RegExp('^' + name + ' ') });
        const providerRequests = () => crossOrigin.filter(url => /tradingview\.com|plenitude\.co\.in/.test(url)).length;
        const requestsBeforeSelection = providerRequests();
        await card.click();
        const trend = page.getByRole('region', { name: name + ' trend', exact: true });
        assert.equal(await card.getAttribute('aria-pressed'), 'true');
        assert.ok((await card.boundingBox()).y < (await trend.boundingBox()).y);
        assert.ok(await trend.evaluate(node => node.closest('.mt-pulse-group')?.nextElementSibling?.textContent.includes('Currencies')));
        assert.equal(await trend.locator('iframe, input[type=file], a[download]').count(), 0);
        const routes = trend.getByRole('region', { name: name + ' · Sources official references' }).locator('a');
        assert.equal(await routes.count(), 3);
        const expected = symbol ? [
          ['www.bseindices.com', path],
          ['www.tradingview.com', '/symbols/' + symbol.replace(':', '-') + '/'],
          ['www.bseindices.com', '/Downloads/Factsheet/' + factsheet]
        ] : [
          ['www.niftyindices.com', path],
          ['www.nseindia.com', '/market-data/live-market-indices'],
          ['www.niftyindices.com', '/reports/historical-data']
        ];
        for (const [i, [host, pathname]] of expected.entries()) {
          const route = routes.nth(i);
          const href = new URL(await route.getAttribute('href'));
          assert.ok(await route.isVisible());
          assert.deepEqual([href.protocol, href.hostname, href.pathname, href.search], ['https:', host, pathname, '']);
          assert.equal(await route.getAttribute('target'), '_blank');
          assert.equal(await route.getAttribute('rel'), 'noopener noreferrer');
        }
        assert.equal(providerRequests(), requestsBeforeSelection, 'Link display alone must not load external providers');
        if (!symbol) {
          assert.equal(await trend.locator('iframe').count(), 0);
          const request = page.waitForRequest(reqUrl => new URL(reqUrl.url()).hostname === 'www.plenitude.co.in');
          await trend.getByRole('button', { name: 'Enable Live Feeds' }).click();
          await request;
          const quoted = trend.frameLocator('iframe');
          await quoted.getByText('NIFTY 50 25,000.00', { exact: true }).waitFor();
          await quoted.getByText('NIFTY BANK 60,000.00', { exact: true }).waitFor();
          await page.getByRole('button', { name: 'Live Feeds: On' }).click();
          assert.equal(await trend.locator('iframe').count(), 0);
          continue;
        }
        assert.ok((await routes.nth(2).innerText()).includes(asOf));
        const embed = trend.getByRole('button', { name: 'Enable Live Feeds' });
        const primary = routes.first();
        assert.ok((await embed.boundingBox()).y < (await primary.boundingBox()).y, 'External link must follow the data control');
        const request = page.waitForRequest('https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js');
        await embed.click();
        await request;
        const iframe = trend.locator('iframe');
        assert.equal(await iframe.count(), 1);
        assert.equal(await iframe.getAttribute('referrerpolicy'), 'no-referrer');
        const html = decodeURIComponent((await iframe.getAttribute('src')).split(',').slice(1).join(','));
        const config = JSON.parse(html.match(/<script[^>]*>([\s\S]+?)<\/script>/)[1]);
        const other = symbol === 'BSE:SENSEX' ? 'BSE:BSE500' : 'BSE:SENSEX';
        assert.deepEqual(config.tabs[0].symbols.map(item => item.s), [symbol, other]);
        assert.ok(html.includes('"showChart":true'));
        assert.ok(!html.includes('NSE:'));
        const priorFrame = await iframe.elementHandle();
        assert.ok(releaseBseScript, 'Synthetic provider request was intercepted');
        releaseBseScript();
        releaseBseScript = null;
        await trend.getByText(/could not load/i).waitFor();
        assert.equal(await iframe.isVisible(), false, 'A failed provider must not reserve a blank chart');
        for (const route of await routes.all()) assert.ok(await route.isVisible(), 'Fallback lost while the provider is blocked');
        const retryRequest = page.waitForRequest('https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js');
        await trend.getByRole('button', { name: /Reload/ }).click();
        await retryRequest;
        assert.equal(await priorFrame.evaluate(node => node.isConnected), false);
        assert.equal(await iframe.count(), 1);
        assert.equal(await routes.count(), 3);
        releaseBseScript?.();
        releaseBseScript = null;
        await page.getByRole('button', { name: 'Live Feeds: On' }).click();
        assert.equal(await trend.locator('iframe').count(), 0);
      }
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
      await page.getByRole('button', { name: 'Show Live Index Numbers' }).waitFor();
      await page.getByRole('button', { name: /^NIFTY 50 / }).waitFor();
      assert.equal(await page.locator('iframe').count(), 0);
      await page.goto(previewUrl, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'Market Today', exact: true }).waitFor();
      await page.waitForURL(/#\/markets\?view=overview$/);
      assert.equal(await page.getByRole('button', { name: /Classic Market|Try Market Today/ }).count(), 0);
      await page.goto(new URL('#/markets?view=funds', base).href, { waitUntil: 'domcontentloaded' });
      await page.getByText('Quick NAV lookup', { exact: true }).click();
      const lookup = page.locator('.md3-fund-search');
      await lookup.getByRole('textbox', { name: 'Scheme name or code' }).fill('125497');
      await lookup.getByRole('button', { name: 'Search funds' }).click();
      await lookup.getByText(/Last verified NAV|Latest reported NAV/).waitFor();
      await lookup.getByRole('link', { name: /Open Fund View/ }).waitFor();
      // Force refresh while upstream is healthy -> upgrades retained cache to Latest reported NAV
      await lookup.getByRole('button', { name: 'Refresh NAV' }).click();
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
