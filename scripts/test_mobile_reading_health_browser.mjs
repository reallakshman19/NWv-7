import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium,devices} from 'playwright';

const base = process.env.MOBILE_RECOVERY_BASE || 'http://127.0.0.1:4291/';
const server = process.env.MOBILE_RECOVERY_BASE ? null : spawn(process.execPath,
  ['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4291','--strictPort','--outDir',process.env.MOBILE_RECOVERY_DIST || 'dist'],
  {stdio:'inherit'});
const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
let browser;
try {
  let ready = false;
  for (let i = 0; i < 40 && !ready; i++) {
    try { ready = (await fetch(base)).ok; } catch { await delay(250); }
  }
  assert.ok(ready,'compiled app preview is ready');
  browser = await chromium.launch({channel:process.env.NW_BROWSER_CHANNEL || undefined,headless:true});
  const page = await browser.newPage({...devices['Pixel 7'],serviceWorkers:'block'});
  const receipt = await fetch(new URL('newsdata/sections_latest.json',base));
  assert.ok(receipt.ok,'preview has a published Sections fixture');
  const publication = await receipt.json();
  assert.ok(publication.sections?.topStories?.length>0,'fixture contains real Top Stories');
  assert.ok(Number.isFinite(publication.fetchedAt),'fixture has a numeric publication time');
  await page.clock.setFixedTime(new Date(publication.fetchedAt+60_000));
  // Hold the actual bundled Sections response in flight; do not fabricate stories.
  let releaseSnapshot;
  const snapshotBlocked = new Promise(resolve => {releaseSnapshot = resolve;});
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin!==new URL(base).origin) return route.abort();
    if (/\/newsdata\/sections_latest\.json$/.test(url.pathname)) await snapshotBlocked;
    return route.continue();
  });
  let missingModule = true;
  let failedRequests = 0;
  await page.route('**/assets/HealthInspector-*.js', route => {
    if (!missingModule) return route.fallback();
    failedRequests++;
    return route.fulfill({status:404,body:'Not found'});
  });
  await page.addInitScript(()=>localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:'classic',homeExecutionPolicy:'on-demand'})));
  try {
    await page.goto(base,{waitUntil:'domcontentloaded'});
    const top = page.getByRole('region',{name:'Top Stories reading fallback'});
    await top.getByRole('heading',{name:'Top Stories'}).waitFor({timeout:15000});
    await top.getByText('Checking for top stories',{exact:false}).waitFor({timeout:5000});
    const health = page.getByTestId('unified-health-control');
    await health.click();
    const panel = page.getByRole('dialog',{name:'Developer health'});
    await panel.getByText('Active issues',{exact:true}).waitFor({timeout:10000});
    assert.equal(failedRequests,0,'opening Quick Health does not fetch the advanced module');
    await panel.getByRole('button',{name:'Operations console'}).click();
    await panel.getByRole('button',{name:'Reload app'}).waitFor({timeout:10000});
    assert.ok(failedRequests>0,'the production lazy module was actually requested and received 404');
    assert.equal(await panel.getByText('Affected dependencies',{exact:true}).count(),1);
    assert.ok(await panel.locator('dd').count()>=3,'the summary remains available');
    await panel.getByRole('button',{name:'Quick view'}).click();
    await panel.getByText('Active issues',{exact:true}).waitFor();
    await panel.getByRole('button',{name:'Close developer health'}).click();
    assert.ok(await top.isVisible(),'Health failure leaves the reading surface usable');
    releaseSnapshot();
    await page.waitForFunction(() => {
      const ranked=document.querySelector('#top-stories');
      const retained=document.querySelector('[aria-label="Top Stories reading fallback"]');
      return (ranked||retained)?.querySelector('a[href^="https://"]');
    },null,{timeout:25000});
    await health.click();
    await panel.getByRole('button',{name:'Operations console'}).click();
    missingModule=false;
    await Promise.all([
      page.waitForEvent('framenavigated',{predicate:frame=>frame===page.mainFrame()}),
      panel.getByRole('button',{name:'Reload app'}).click()
    ]);
    await health.click();
    await panel.getByRole('button',{name:'Operations console'}).click();
    await panel.getByRole('navigation',{name:'Operations console'}).waitFor({timeout:15000});
    console.log('PASS: published stories without reload; Quick Health stays available across advanced-module failure; console restores after reload');
  } finally {releaseSnapshot();}
} finally {
  await browser?.close();
  server?.kill();
}
