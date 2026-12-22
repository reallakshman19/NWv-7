/**
 * Read-only proof of the built Market page against real browser providers.
 * The report contains only source IDs, status and dates.
 */
import { chromium } from 'playwright';
import { evaluateEcbFxObservation, evaluateFxObservation } from '../src/market/features/macro/fxFreshness.js';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';

const BASE = 'http://127.0.0.1:4173/';
const REPORT = 'reports/market-r3d-browser-provider-live.json';
const started = new Date().toISOString();
const results = [];
const sourceRequests = [];
const DAILY_BASES = ['USD', 'EUR', 'GBP'];
const OMR_LOOKUP = 'https://api.frankfurter.dev/v2/rate/omr/inr';
const REFERENCE_HOSTS = new Set(['api.frankfurter.dev', 'data-api.ecb.europa.eu', 'allratestoday.com', 'api.mfapi.in']);
const DELIVERY_HOST = {
  Frankfurter: 'api.frankfurter.dev', 'ECB Data API': 'data-api.ecb.europa.eu', AllRatesToday: 'allratestoday.com'
};

function referenceRow(page, label) {
  return page.getByRole('list', { name: 'Dated currency references' })
    .getByRole('listitem').filter({ has: page.getByText(label, { exact: true }) });
}

function matchesAutomaticEcbRequest(url, base) {
  const legs = base === 'EUR' ? 'INR' : base + ',INR';
  return url.href === 'https://api.frankfurter.dev/v2/rate/' + base.toLowerCase() + '/inr?providers=ecb' ||
    (url.origin === 'https://data-api.ecb.europa.eu' &&
      url.pathname === '/service/data/EXR/D.' + legs.replace(',', '+') + '.EUR.SP00.A') ||
    url.href === 'https://allratestoday.com/api/compat/frankfurter/latest?from=EUR&to=' + legs;
}

async function captureEcbRate(page, base) {
  const row = referenceRow(page, base + ' / INR');
  await row.locator('time').waitFor({ timeout: 30000 });
  const providerAsOf = await row.locator('time').getAttribute('datetime');
  const classification = evaluateEcbFxObservation(providerAsOf);
  const credit = await row.locator('.md3-fx-meta').textContent();
  const delivery = credit.includes('AllRatesToday') ? 'AllRatesToday' :
    credit.includes('ECB Data API') ? 'ECB Data API' : credit.includes('Frankfurter') ? 'Frankfurter' : null;
  if (!classification || !delivery || !sourceRequests.some(url =>
    url.hostname === DELIVERY_HOST[delivery] && matchesAutomaticEcbRequest(url, base))) {
    throw new Error('INVALID_ECB_REFERENCE_EVIDENCE_' + base);
  }
  if (delivery === 'AllRatesToday' && await row.getByRole('link', { name: 'AllRatesToday' }).getAttribute('href') !== 'https://allratestoday.com/') {
    throw new Error('MISSING_ALLRATESTODAY_CREDIT');
  }
  results.push({
    sourceId: 'ecb-' + base.toLowerCase() + '-inr', delivery, ok: true, providerAsOf, freshness: classification.freshness
  });
}

async function captureRequestedOmr(page) {
  const row = referenceRow(page, 'OMR / INR');
  const [reply] = await Promise.all([
    page.waitForResponse(response => response.url() === OMR_LOOKUP && response.ok(), { timeout: 15000 }),
    row.getByRole('button', { name: 'Check OMR / INR', exact: true }).click()
  ]);
  const { base, quote, date, rate } = await reply.json();
  const classification = evaluateFxObservation(date);
  if (base !== 'OMR' || quote !== 'INR' || !classification || !Number.isFinite(rate) || rate <= 0) {
    throw new Error('INVALID_OMR_REFERENCE_EVIDENCE');
  }
  await row.getByRole('button', { name: 'Refresh OMR / INR', exact: true }).waitFor({ timeout: 15000 });
  const pegSelected = await row.getByText('Peg-derived daily estimate', { exact: true }).isVisible();
  const displayedDate = await row.locator('time').getAttribute('datetime');
  if (!displayedDate || (pegSelected ? displayedDate < date : displayedDate !== date)) {
    throw new Error('WRONG_OMR_DISPLAY_DATE');
  }
  results.push({ sourceId: 'frankfurter-omr-inr', ok: true, providerAsOf: date, freshness: classification.freshness, pegSelected });
}

async function captureNav(page) {
  const code = '125497';
  await page.locator('#market-tab-funds').click();
  await page.getByText('Quick NAV lookup', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Scheme name or code' }).fill(code);
  await page.getByRole('button', { name: 'Search funds', exact: true }).click();
  const latestReport = page.getByText(/Latest reported NAV/);
  await latestReport.waitFor({ timeout: 15000 });
  const providerAsOf = await latestReport.locator('time').getAttribute('datetime');
  const matchingRequests = sourceRequests.filter(url =>
    url.pathname === '/mf/' + code || url.pathname === '/mf/' + code + '/latest');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(providerAsOf) || !matchingRequests.length || matchingRequests.length > 2) {
    throw new Error('INVALID_MFAPI_BROWSER_RESULT');
  }
  results.push({
    sourceId: 'mfapi-scheme-' + code, ok: true, providerAsOf,
    transport: matchingRequests.at(-1).pathname.endsWith('/latest') ? 'LATEST' : 'BOUNDED_HISTORY'
  });
}

async function awaitPreview() {
  for (let retry = 0; retry < 65; retry += 1) {
    try {
      const response = await fetch(BASE, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* Wait for local preview server only. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('LOCAL_VITE_PREVIEW_NOT_READY');
}

let preview = null;
let browser = null;
try {
  preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview',
    '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { stdio: 'ignore' });
  await awaitPreview();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('request', request => {
    const url = new URL(request.url());
    if (REFERENCE_HOSTS.has(url.hostname)) sourceRequests.push(url);
  });
  await page.goto(BASE + '#/market-classic?view=currency-macro', { waitUntil: 'domcontentloaded', timeout: 30000 });
  for (const base of DAILY_BASES) await captureEcbRate(page, base);
  if (!sourceRequests.every(url => DAILY_BASES.some(base => matchesAutomaticEcbRequest(url, base))) ||
      !DAILY_BASES.every(base => sourceRequests.some(url => matchesAutomaticEcbRequest(url, base)))) {
    throw new Error('UNEXPECTED_AUTOMATIC_PROVIDER_REQUESTS');
  }
  await captureRequestedOmr(page);
  await captureNav(page);
  await context.close();
} catch (error) {
  results.push({ sourceId: 'harness', ok: false, error: String(error?.message || error) });
} finally {
  await browser?.close().catch(() => {});
  preview?.kill('SIGTERM');
  await fs.mkdir('reports', { recursive: true });
  const success = results.length === DAILY_BASES.length + 2 && results.every(item => item.ok);
  const report = {
    verificationType: 'real-browser-cross-origin-acquisition',
    source: 'Playwright Chromium on built Market page',
    startedAt: started, finishedAt: new Date().toISOString(),
    sourceRequests: sourceRequests.length,
    status: success ? 'PASS' : 'HOLD',
    noRateOrNavValuesPublished: true,
    results
  };
  await fs.writeFile(REPORT, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  if (!success) process.exitCode = 1;
}
