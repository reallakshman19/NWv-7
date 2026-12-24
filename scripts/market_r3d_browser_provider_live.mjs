/**
 * Read-only proof of the built Quick Market info page against real providers in a real browser.
 * The report holds source names, states and dates, never a rate or a NAV.
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { evaluateFxObservation } from '../src/market/features/macro/fxFreshness.js';
import { ENGINE_CACHE_KEY } from '../src/market-s/refresh/engine.js';
import { pairView } from '../src/market-s/data/rates.js';
import { formatDay } from '../src/market-s/ui/format.js';

const BASE = 'http://127.0.0.1:4173/', REPORT = 'reports/market-r3d-browser-provider-live.json';
const PAIRS = ['OMR/INR', 'USD/INR', 'EUR/INR', 'GBP/INR'], FUND = '125497';
/** Any of the page's three currency sources will do, as long as the one it names has answered. */
const RATE_HOSTS = { frankfurter: 'api.frankfurter.dev', 'er-api': 'open.er-api.com', 'currency-api-pages': 'latest.currency-api.pages.dev' };
/** These providers don't take visits by robots. Their boxes stay empty here. */
const NO_ROBOTS = /(^|\.)(plenitude\.co\.in|trendlyne\.com)$/;
const started = new Date().toISOString(), results = [], answered = [];

async function captureRates(page) {
  await page.goto(BASE + '#/market-s?tab=currency', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  const table = page.locator('.ms-pairs');
  await table.waitFor({ timeout: 30_000 });
  for (const pair of PAIRS) {
    const shown = await table.getByRole('row').filter({ has: page.getByRole('cell', { name: pair, exact: true }) }).locator('strong').textContent();
    if (!(Number(shown.replace(/,/g, '')) > 0)) throw new Error('NO_RATE_SHOWN_' + pair);
  }
  const held = await page.waitForFunction(key => { const row = JSON.parse(localStorage.getItem(key))?.items?.rates; return row && { source: row.sourceId, value: row.value }; }, ENGINE_CACHE_KEY, { timeout: 15_000 }).then(handle => handle.jsonValue());
  // Currencies of one answer can end on different days. The heading gives the first pair's own.
  const { date } = pairView(held.value, PAIRS[0]), freshness = evaluateFxObservation(date)?.freshness;
  if (!freshness || !answered.some(url => url.hostname === RATE_HOSTS[held.source])) throw new Error('INVALID_RATE_EVIDENCE');
  if (!(await page.getByRole('heading', { name: 'Rates, ' + formatDay(date, Date.now()) }).isVisible())) throw new Error('WRONG_RATE_DATE_SHOWN');
  results.push({ sourceId: held.source, ok: true, providerAsOf: date, freshness, pairs: PAIRS.length });
}

async function captureNav(page) {
  await page.evaluate(hash => { location.hash = hash; }, `#/market-s?tab=funds&sub=find&key=${FUND}`);
  const line = page.getByText(/^NAV \d/).first();
  await line.waitFor({ timeout: 30_000 });
  // The page shows a day and month. Which of the last ten days is it?
  const shown = (await line.textContent()).slice(4), days = Array.from({ length: 10 }, (_, back) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10));
  const providerAsOf = days.find(day => shown.split(',')[0] === formatDay(day, Date.now()));
  if (!providerAsOf || !answered.some(url => url.hostname === 'api.mfapi.in' && url.pathname.startsWith('/mf/' + FUND))) throw new Error('INVALID_NAV_EVIDENCE');
  results.push({ sourceId: 'mfapi', ok: true, providerAsOf });
}

async function awaitPreview() {
  for (let turn = 0; turn < 65; turn += 1) {
    try { if ((await fetch(BASE, { signal: AbortSignal.timeout(1000) })).ok) return; } catch { /* not up yet */ }
    await new Promise(done => setTimeout(done, 250));
  }
  throw new Error('LOCAL_VITE_PREVIEW_NOT_READY');
}

let preview = null, browser = null;
try {
  preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { stdio: 'ignore' });
  await awaitPreview();
  const { MARKET_BROWSER_EXECUTABLE: executablePath, HTTPS_PROXY: server } = process.env;
  browser = await chromium.launch({ ...(executablePath && { executablePath }), ...(server && { proxy: { server, bypass: '127.0.0.1' } }) });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route(url => NO_ROBOTS.test(url.hostname), route => route.abort());
  const page = await context.newPage();
  page.on('response', response => { if (response.ok()) answered.push(new URL(response.url())); });
  for (const work of [captureRates, captureNav]) await work(page);
} catch (error) {
  results.push({ sourceId: 'harness', ok: false, error: String(error?.message || error) });
} finally {
  await browser?.close().catch(() => {});
  preview?.kill('SIGTERM');
  await fs.mkdir('reports', { recursive: true });
  const success = results.length === 2 && results.every(item => item.ok);
  const report = {
    verificationType: 'real-browser-cross-origin-acquisition', source: 'Playwright Chromium on the built Quick Market info page',
    startedAt: started, finishedAt: new Date().toISOString(), status: success ? 'PASS' : 'HOLD', noRateOrNavValuesPublished: true, results,
  };
  await fs.writeFile(REPORT, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  if (!success) process.exitCode = 1;
}
