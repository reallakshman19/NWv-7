import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, devices } from 'playwright';
// Run after npm run build. Optional BATCH_DIST selects another immutable build.
const launchOptions = process.env.CHROMIUM_EXECUTABLE ? {
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--no-zygote', '--single-process'],
} : {};
const dist = path.resolve(process.env.BATCH_DIST || 'dist');
const baseline = process.env.BATCH_BASELINE === '1';
const origin = 'https://reallakshman19.github.io';
const base = origin + '/NWv-7/';
const raw = JSON.parse(await fs.readFile(dist + '/newsdata/sections_latest.json','utf8'));
const cloud = JSON.parse(await fs.readFile(dist + '/newsdata/sections_cloudflare_latest.json','utf8'));
const buzz = JSON.parse(await fs.readFile(dist + '/newsdata/buzz_retained_latest.json','utf8'));
const snapshotTime = Math.max(raw.fetchedAt, Date.parse(buzz.generatedAt) || 0) + 15 * 60 * 1000;
const partial = { ...raw, sections: { ...raw.sections, world: [] } };
const mime = { '.js': 'application/javascript', '.css': 'text/css', '.html':'text/html', '.json':'application/json', '.svg':'image/svg+xml' };
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
for (const width of (process.env.BATCH_WIDTHS || '1440,390').split(',').map(Number)) {
  const browser = await chromium.launch(launchOptions);
  try {
  const context = await browser.newContext({ ...(width === 390 ? devices['Pixel 7'] : {}), viewport: {width,height:900}, serviceWorkers:'block' });
  let phase = 'boot', document = 0, sections = [], buzzReads = 0;
  const faults = [];
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const respond = (status,json) => route.fulfill({ status, json, headers: {'access-control-allow-origin':'*'}});
    try {
    if (url.hostname.endsWith('workers.dev') && url.pathname.endsWith('/preview/sections/latest')) {
      sections.push({ provider:'cloud', token:url.searchParams.get('nw_refresh'), phase });
      if (phase === 'recover') return respond(200,{...cloud, fetchedAt:raw.fetchedAt, sections:raw.sections});
      return respond(503,{});
    }
    if (url.pathname.endsWith('/sections_latest.json')) {
      sections.push({ provider:url.origin===origin?'pages':'raw', token:url.searchParams.get('nw_refresh'), phase });
      if (url.origin !== origin || phase === 'outage') return respond(503,{});
      if (phase === 'boot' || phase === 'reload') await pause(1900);
      return respond(200, phase === 'partial' ? partial : raw);
    }
    if (url.pathname.endsWith('/buzz_retained_latest.json')) {
      buzzReads += 1;
      await pause(1700);
      return respond(200,buzz);
    }
    if (url.origin !== origin) return respond(503,{});
    if (route.request().resourceType() === 'document') document += 1;
    const rel = url.pathname.slice('/NWv-7/'.length) || 'index.html';
    const file = path.resolve(dist,rel);
    if (!file.startsWith(dist + '/')) return respond(404,{});
    return route.fulfill({ status:200, contentType:mime[path.extname(file)], body:await fs.readFile(file) });
    } catch { await route.abort().catch(()=>{}); }
  });
  const p = await context.newPage();
  p.on('pageerror', e=>faults.push(e.message));
  await p.clock.install({time:new Date(snapshotTime)});
  const world = p.locator('#world-news article');
  const headlines = p.locator('#top-stories article');
  const go = route => p.evaluate(value=>{location.hash=value},route);
  const waitSections = async () => {
    await world.first().waitFor({timeout:18_000});
    await headlines.first().waitFor({timeout:18_000});
  };
  await p.goto(base,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(() => Boolean(document.querySelector('nav.bottom-nav')));
  if (width===390 && !baseline) {
    await p.locator('.page-container[class*="mode-"]').first().waitFor({ timeout:4_000 });
    // Deliver mobile touch events to the app's real document listeners. This
    // avoids a CDP hit-test selecting a nested independently scrolling panel.
    await p.evaluate(() => {
      window.scrollTo(0, 0);
      const target = document.body;
      const fire = (type, y) => {
        const touches = y ? [new Touch({ identifier: 1, target, clientX: 180, clientY: y })] : [];
        target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches }));
      };
      fire('touchstart', 180);
      fire('touchmove', 280);
      fire('touchmove', 360);
      fire('touchend');
    });
  }
  await waitSections();
  if (width===390 && !baseline) {
    await p.waitForFunction(()=>sessionStorage.getItem('nw.sections.last-good.v1'));
    for(let i=0;i<45&&!sections.some(r=>r.provider==='pages'&&r.token);i++)await pause(200);
    assert.equal(new Set(sections.filter(r=>r.provider==='pages' && r.token).map(r=>r.token)).size,1);
    await p.waitForFunction(() => !Array.from(document.querySelectorAll('[role="status"]'))
      .some(node => node.textContent === 'Refreshing…'));
  }
  const original = await world.count();
  console.log('main rendered',width,original,sections);
  const worldBefore = await world.first().innerText();
  const cloudBeforeBuzz = sections.filter(r=>r.provider==='cloud').length;
  await go('/tech-social');
  await p.getByRole('button',{name:"H'wood"}).click();
  await p.locator('#entertainment .image-card__headline').first().waitFor({timeout:13_000});
  const hollywood = await p.locator('#entertainment .image-card__headline').count();
  await p.getByRole('button',{name:'OTT'}).click();
  await p.locator('#entertainment .image-card__headline').first().waitFor({timeout:13_000});
  const ott = await p.locator('#entertainment .image-card__headline').count();
  const cloudClaimsOnBuzz = sections.filter(r=>r.provider==='cloud').length-cloudBeforeBuzz;
  if (!baseline) assert.equal(cloudClaimsOnBuzz,0,'Buzz must reuse Sections rather than request a second authority read');
  phase='partial';
  await go('/refresh');
  const activate = name => baseline ? p.getByRole('button',{name}).press('Enter') : p.getByRole('button',{name}).click();
  await activate('Select All');
  await activate('Refresh Now');
  if (baseline) await p.waitForURL('**/#/');
  else {
    await p.getByRole('list',{name:'Refresh results'}).waitFor({timeout:14_000});
    await p.getByText('World News: Showing earlier data',{exact:true}).waitFor();
    await p.getByText(/India News: (Updated|Unchanged)/).waitFor();
    await go('/data-health');
    await p.getByTestId('data-health-panel').waitFor({timeout:8_000}).catch(async error => {
      console.log('health page error',faults,await p.locator('body').innerText()); throw error;
    });
    const health = p.getByRole('region',{name:'Latest Sections refresh'});
    await health.locator('li').filter({hasText:/world: retained/}).first().waitFor({timeout:8_000});
    await go('/');
  }
  let worldAfterPartial;
  if(baseline){await p.locator('#world-news').waitFor(); worldAfterPartial=await world.count();}
  else {
    await waitSections();
    worldAfterPartial=await world.count();
    assert.equal(await world.first().innerText(),worldBefore);
    phase='reload';
    await p.reload({waitUntil:'domcontentloaded'});
    await world.first().waitFor({timeout:1500});
    assert.equal(await world.count(),original);
    assert.equal(document,2,'a reload was explicitly performed only at the reload test step');
    phase='recover';
    await go('/refresh');
    await p.getByRole('button',{name:'Select All'}).click();
    await p.getByRole('button',{name:'Refresh Now'}).click();
    await p.getByRole('list',{name:'Refresh results'}).waitFor({timeout:14_000});
    assert.ok(sections.some(r=>r.provider==='cloud'&&r.phase==='recover'&&r.token));
    await go('/following');
    await p.getByRole('textbox',{ name:'Topic name' }).fill('Rajini');
    await p.getByRole('button',{ name:'Follow', exact:true }).click();
    const badge = p.locator('.bottom-nav__item[href$="/following"] .bottom-nav__unread');
    await badge.waitFor({timeout:12_000});
    const before = await badge.innerText();
    await p.getByRole('button',{name:'Refresh updates'}).press('Enter');
    await p.getByRole('button',{name:'Refresh updates'}).waitFor({timeout:12_000});
    assert.equal(await badge.innerText(),before,'replaying the same feed must not add unread topics');

  }
  console.log(JSON.stringify({width,baseline,original,worldAfterPartial,hollywood,ott,cloudClaimsOnBuzz,document,buzzReads,faults,sections}));
  assert.deepEqual(faults,[]);
  await context.close();
  } finally { await browser.close(); }
}
