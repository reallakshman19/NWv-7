/**
 * The app in Tamil, in a real browser: switching in Settings, reloading, using the pages, and English left as it was.
 *   TAMIL_DIST=<built site> NW_BROWSER=<path to Chromium, optional> node scripts/test_tamil_browser.mjs
 */
import assert from 'node:assert/strict';
import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, join } from 'node:path';
import { chromium, devices } from 'playwright';

const dist = process.env.TAMIL_DIST || 'dist';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((request, response) => {
  let file = join(dist, decodeURIComponent(new URL(request.url, 'http://x').pathname).replace(/^\/NWv-7/, '') || '/');
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(response);
});
await new Promise(done => server.listen(0, done));
const site = `http://127.0.0.1:${server.address().port}/NWv-7/`;
const browser = await chromium.launch({ executablePath: process.env.NW_BROWSER || undefined });
const TAMIL = /[\u0B80-\u0BFF]/;
let done = 0;

async function check(name, device, saved, run) {
  const context = await browser.newContext({ ...device, serviceWorkers: 'block', locale: 'en-IN', timezoneId: 'Asia/Muscat' });
  if (saved) await context.addInitScript(value => { if (!localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify({ schemaVersion: 2, ...value })); }, saved);
  const page = await context.newPage(); const errors = []; const files = [];
  page.on('pageerror', error => errors.push(String(error))); page.on('request', request => files.push(request.url()));
  const open = async (route, wait) => { await page.goto(`${site}#/${route}`); await page.locator(wait).first().waitFor({ timeout: 20000 }); };
  try { await run({ page, open, files }); assert.deepEqual(errors, []); done += 1; console.log('ok  ', name); }
  catch (error) { console.log('FAIL', name, '\n', error); process.exitCode = 1; }
  await context.close();
}
const phone = devices['Pixel 7']; const small = { ...phone, viewport: { width: 360, height: 740 } }; const computer = { viewport: { width: 1366, height: 900 } };
const label = page => page.locator('.bottom-nav [data-nav-cycle=primary] [data-nav-path="/my-planner"] .bottom-nav__label, .bottom-nav--desktop [data-nav-path="/my-planner"] .bottom-nav__label').first();
const loadsTamil = files => files.some(file => /tamilPage|TamilHeadlines|tamil_retained/.test(file));
const HOUR = 3_600_000;
/** Tamil news with today's clock, so the test does not age with the published file. */
const tamilNews = async (page, titles) => page.route('**/newsdata/tamil_retained_latest.json', route => {
  const now = Date.now(); const at = now - HOUR;
  const items = titles.map(([title, hubGroup], index) => ({ id: `t${index}`, title, summary: '', url: `https://desk${index}.example/news/${index}`, source: `Desk ${index}`, hubGroup, language: 'ta',
    buzzSection: 'tamil-news', publishedAt: at, publishedAtSource: 'published_parsed', timestampConfidence: 'high', firstSeenAt: at, lastVerifiedAt: at, retention: { freshUntil: at + 36 * HOUR, displayUntil: at + 36 * HOUR } }));
  return route.fulfill({ json: { schemaVersion: 1, kind: 'tamil_rolling_retention', policyVersion: 'tamil-retention-v1', generatedAt: now, maxItems: 400, maxBytes: 3_000_000, items } });
});
const NEWS = [['கோவையில் புதிய நூலகம் திறப்பு', 'tamilnadu'], ['துபாயில் புத்தாண்டு வாணவேடிக்கை', 'gulf'], ['Rain in Chennai: சென்னையில் கனமழை', 'tamilnadu']];

const checks = [
  ['English loads nothing of it', phone, null, async ({ page, open, files }) => {
    await open('my-planner', '[role=tab]'); await page.waitForTimeout(1500);
    await open('', '.news-section'); await open('tech-social', '.hub-card'); await page.waitForTimeout(800);
    assert.equal(loadsTamil(files), false); await open('my-planner', '[role=tab]'); assert.equal(await label(page).textContent(), 'Planner'); assert.equal(TAMIL.test(await page.locator('body').innerText()), false);
  }],
  ['switch in Settings, reload, switch back', computer, null, async ({ page, open }) => {
    await open('settings', '.settings-select'); const before = await page.locator('.settings-tab-content').innerText();
    const language = page.getByLabel('Language / மொழி'); await language.selectOption('ta');
    await page.waitForFunction(() => document.documentElement.lang === 'ta'); assert.equal(await page.locator('.header__back [role=heading]').textContent(), 'அமைப்புகள்');
    await page.reload(); await page.getByText('தோற்றம்').first().waitFor(); assert.equal(await label(page).textContent(), 'திட்டம்');
    await language.selectOption('en'); await page.waitForFunction(() => document.documentElement.lang === 'en');
    assert.equal(await page.locator('.settings-tab-content').innerText(), before); assert.equal(await label(page).textContent(), 'Planner');
  }],
  ['no English flash when the app opens', phone, { language: 'ta' }, async ({ page }) => {
    await page.addInitScript(() => { window.seen = []; const look = () => { const text = document.querySelector('.bottom-nav__label')?.textContent; if (text) window.seen.push(text); requestAnimationFrame(look); }; look(); });
    await page.goto(`${site}#/my-planner`); await page.locator('[role=tab]').first().waitFor(); await page.waitForTimeout(800);
    assert.deepEqual([...new Set(await page.evaluate(() => window.seen))], ['முகப்பு']);
  }],
  ['a new Planner item keeps the reader\'s words, and the tabs fit a small phone', small, { language: 'ta' }, async ({ page, open }) => {
    await open('my-planner', '[role=tab]'); await page.getByRole('button', { name: '+ புதியது சேர்', exact: true }).click();
    await page.getByLabel('தலைப்பு').fill('Buy milk and Weather'); await page.getByRole('button', { name: 'சேர்', exact: true }).last().click();
    const item = page.locator('.nw-plan-item', { hasText: 'Buy milk and Weather' }).first(); await item.waitFor();
    assert.match(await page.getByRole('tab').first().textContent(), /வாரம்\s*1/);
    await page.getByRole('tab', { name: /யோசனைகள்/ }).click(); await page.getByRole('tab', { name: /வாரம்/ }).click(); await item.waitFor();
    const tabs = page.getByRole('tab'); const width = page.viewportSize().width;
    for (let i = 0; i < await tabs.count(); i += 1) { const box = await tabs.nth(i).boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= width + 1, `tab ${i} is cut`); }
  }],
  ['Tamil news comes first on Home and in the Hub, word for word', phone, { language: 'ta' }, async ({ page, open }) => {
    await tamilNews(page, NEWS);
    await open('', '#tamil-news .hub-card'); assert.deepEqual((await page.locator('#tamil-news .hub-card__title').allTextContents()).sort(), NEWS.map(([title]) => title).sort());
    assert.equal(await page.locator('.news-sections > *').first().getAttribute('id'), 'tamil-news');
    await open('tech-social', '#hub-tamil-news .hub-card'); assert.equal(await page.locator('.hub-section').first().getAttribute('id'), 'hub-tamil-news');
    await open('tech-social?c=tamil-news&s=gulf', '.hub-card'); assert.equal(await page.locator('.hub-card').count(), 1); await page.getByRole('button', { name: 'வளைகுடா 1', exact: true }).waitFor();
    await page.locator('.hub-card__actions a').click(); await page.locator('.topic-search__more select').first().waitFor();
    assert.ok((await page.locator('.topic-search__more select').evaluateAll(list => list.map(select => select.value))).includes('ta'), 'the search is in Tamil');
  }],
  ['on a computer Tamil news uses the full width, and nothing is pushed down or squeezed, and the weather stays in view', computer, { language: 'ta' }, async ({ page, open }) => {
    await tamilNews(page, NEWS); await open('', '#tamil-news .hub-card'); await page.locator('.quick-weather-card').first().waitFor();
    for (const width of [1900, 1366, 1100]) {
      await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(300);
      const box = Object.fromEntries(await Promise.all([['left', '.left-col'], ['right', '.right-col'], ['news', '#tamil-news'], ['top', '#top-stories'], ['weather', '.quick-weather-card']].map(async ([name, css]) => [name, await page.locator(css).first().boundingBox()])));
      assert.ok(Math.abs(box.news.width - box.right.width) < 2 && Math.abs(box.top.width - box.right.width) < 2, `${width}: half of the page is empty`);
      assert.ok(box.weather.width > 300, `${width}: Quick Weather is squeezed`);
      if (width > 1180) assert.ok(Math.abs(box.left.y - box.right.y) < 2, `${width}: a gap above Quick Weather`); else assert.ok(box.right.y >= box.left.y + box.left.height, `${width}: the columns overlap`);
      if (width <= 1180) continue;
      const y = await page.evaluate(async () => { scrollTo({ top: 600, behavior: 'instant' }); await new Promise(done => setTimeout(done, 200)); const top = css => document.querySelector(css).getBoundingClientRect(); const seen = { scrolled: scrollY, menu: top('.bottom-nav').bottom, weather: top('.quick-weather-card').top, header: top('.header').bottom }; scrollTo({ top: 0, behavior: 'instant' }); return seen; });
      assert.ok(y.scrolled > 300 && y.weather >= y.menu && y.weather < y.menu + 40, `${width}: the weather scrolls away`); assert.ok(y.header <= 0, `${width}: the page header stays`);
    }
  }],
  ['Trending says what it is about in both languages, and a tap opens the reports', phone, { language: 'ta' }, async ({ page, open }) => {
    const at = Date.now() - 600_000; const report = (like, title, source, i) => ({ ...like, title, source, sourceGroup: source.toLowerCase(), url: `https://example.com/t${i}`, summary: 'What happened.', publishedAt: at, id: `trend-test-${i}`, legacyId: `trend-test-${i}`, language: 'en' });
    await page.route('**/newsdata/sections_latest.json', async route => {
      const answer = await route.fetch(); const body = await answer.json(); const like = body.sections.world[0];
      // The day's real stories count as one publisher, so only the topic below can trend, whatever the news is.
      for (const lane of Object.keys(body.sections)) body.sections[lane] = body.sections[lane].map(story => ({ ...story, source: 'Example', sourceGroup: 'example' }));
      body.sections.world = [report(like, 'Crowds greet Zubair Karimov in Samarkand', 'BBC', 1), report(like, 'Why Samarkand waited years for Zubair Karimov', 'Reuters', 2), report(like, 'Zubair Karimov opens a school in Samarkand in 2026', 'NDTV', 3), ...body.sections.world];
      await route.fulfill({ response: answer, json: body });
    });
    await open('', '#trending .trending__row'); const row = page.locator('.trending__row').first(); assert.equal(await page.locator('.trending__row').count(), 1);
    assert.match(await page.locator('#trending h2').innerText(), /பேசப்படுபவை/); assert.match(await row.innerText(), /Zubair Karimov[\s\S]*3 மூலங்கள்/);
    assert.doesNotMatch(await page.locator('#trending').innerText(), /#/); assert.equal(await page.locator('.trending__more').count(), 0);
    await row.tap(); assert.equal(await page.locator('.trending__more li a').count(), 3); await page.locator('.trending__more').getByText('＋ பின்தொடர்').waitFor();
    await row.tap(); assert.equal(await page.locator('.trending__more').count(), 0);
  }],
  ['Tamil news can be switched off, also on Home', phone, { language: 'ta' }, async ({ page, open }) => {
    await tamilNews(page, NEWS); await open('tech-social', '#hub-tamil-news .hub-card');
    await page.getByRole('button', { name: 'ஹப்பை மாற்றியமை' }).click(); await page.getByRole('checkbox', { name: 'தமிழ் செய்திகள்' }).uncheck(); await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#hub-tamil-news')); await open('', '.news-section'); await page.waitForTimeout(800); assert.equal(await page.locator('#tamil-news').count(), 0);
  }],
  ['Home still opens when Tamil news is missing, and says so', phone, { language: 'ta' }, async ({ page, open }) => {
    await page.route('**/newsdata/tamil_retained_latest.json', route => route.fulfill({ status: 404, body: '' }));
    await open('', '#tamil-news .hub-note'); assert.match(await page.locator('#tamil-news').innerText(), /பெற முடியவில்லை/); await page.locator('.news-section').first().waitFor();
  }],
  ['an English reader can ask for Tamil news', computer, null, async ({ page, open }) => {
    await tamilNews(page, NEWS); await open('tech-social', '.hub-card'); assert.equal(await page.locator('#hub-tamil-news').count(), 0);
    await page.getByRole('button', { name: 'Customise Hub' }).click(); await page.getByRole('checkbox', { name: 'Tamil news' }).check(); await page.keyboard.press('Escape');
    await page.locator('#hub-tamil-news .hub-card').first().waitFor(); assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  }],
  ['headlines are the same in both languages', computer, { language: 'ta', hub: { hidden: ['tamil-news'] } }, async ({ page, open }) => {
    // The Hub fills in several steps: read it once it has stopped changing.
    const read = async () => {
      await open('tech-social', '.hub-card'); const titles = () => page.locator('.hub-card h3, .hub-card__title').allTextContents(); let last = [];
      for (let same = 0, i = 0; same < 4 && i < 30; i += 1) { await page.waitForTimeout(700); const now = await titles(); same = now.join() === last.join() ? same + 1 : 0; last = now; }
      return last;
    };
    const tamil = await read(); assert.ok(tamil.length > 5); assert.match(await page.locator('main').innerText(), /உங்களுக்காக/);
    await page.evaluate(() => { const saved = JSON.parse(localStorage.getItem('dailyEventAI_settings')); localStorage.setItem('dailyEventAI_settings', JSON.stringify({ ...saved, language: 'en' })); });
    await page.reload(); assert.deepEqual(await read(), tamil);
  }],
  ['pages for later keep their English, with a Tamil menu', phone, { language: 'ta' }, async ({ page, open }) => {
    await open('insight', '.bottom-nav__label'); await page.waitForTimeout(2500);
    assert.equal(await label(page).textContent(), 'திட்டம்'); await page.getByRole('heading', { name: 'Top insights' }).waitFor();
  }],
  ...[['up-ahead', 'வருபவை'], ['weather', 'அடுத்த சில மணிநேரம்'], ['following', 'பின்தொடர்பவை'], ['more', 'நாளிதழ்'], ['refresh', 'இப்போதே புதுப்பி']].flatMap(([route, text]) => [['phone', small], ['computer', computer]].map(([name, device]) =>
    [`${route} on a ${name} is in Tamil and fits`, device, { language: 'ta', followedTopics: [{ id: 't', name: 'Cricket', query: 'Cricket' }] }, async ({ page, open }) => {
      await open(route, `text=${text}`); await page.waitForTimeout(1200);
      const { wide, screen } = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth, screen: document.documentElement.clientWidth }));
      assert.ok(wide <= screen + 1, `wider than the screen: ${wide} > ${screen}`);
    }]))
];
const queue = [...checks];
await Promise.all([0, 1, 2, 3].map(async () => { while (queue.length) await check(...queue.shift()); }));
await browser.close(); server.close();
console.log(`${done} of ${checks.length} passed`);
