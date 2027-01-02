import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.STORY_FRAME_BASE || 'http://127.0.0.1:42988/';
const snapshot = JSON.parse(await readFile('public/newsdata/sections_latest.json', 'utf8'));
// Exercise a Breaking story card even when the published Sections sample has no
// Breaking flag. Keep its actual URL, text and original timestamp intact.
snapshot.sections.topStories[0].isBreaking = true;
const browser = await chromium.launch({ executablePath: process.env.NW_BROWSER, headless: true });
let cases = 0;
try {
  for (const width of [320, 390, 1366]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
    try {
      await context.route('**/*', route => {
        const url = route.request().url();
        if (!url.startsWith(base)) return route.abort();
        if (new URL(url).pathname === new URL('newsdata/sections_latest.json',base).pathname) return route.fulfill({json:snapshot});
        return route.continue();
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(snapshot.fetchedAt + 45 * 60000));
      await page.addInitScript(() => localStorage.setItem('dailyEventAI_settings', JSON.stringify({uiMode:'classic',homeExecution:'on-demand',fontSize:16})));
      await page.goto(base + '?preferSnapshots=true#/', {waitUntil:'domcontentloaded'});
      const row = page.locator('#top-stories .mnc-evidence-row').filter({has:page.locator('.mnc-badge--breaking')}).first();
      await row.waitFor({timeout:30000});
      for (const font of [16,26,34]) {
        const measured = await row.evaluate((el, font) => {
          document.documentElement.style.setProperty('--text-size', font + 'px');
          const row = el.getBoundingClientRect();
          const items = [...el.querySelectorAll('.mnc-badge--breaking,button')].map(x=>x.getBoundingClientRect());
          const centers = items.map(x=>x.top+x.height/2);
          return {align:Math.max(...centers)-Math.min(...centers), overflow:Math.max(...items.map(x=>x.right))-row.right, count:items.length};
        }, font);
        assert.ok(measured.count===3 && measured.align<=1 && measured.overflow<=1, JSON.stringify({width,font,measured}));
        cases++;
      }
      const sources = row.getByRole('button',{name:/^Sources \(/});
      const count = Number.parseInt(await sources.innerText(), 10);
      await sources.click();
      const panel = page.getByRole('region',{name:'Sources',exact:true});
      await panel.getByText(count === 0 ? 'No separate source is linked yet.' : count === 1 ? 'One source is linked so far.' : count + ' separate sources are linked.',{exact:true}).waitFor();
      assert.equal(await page.locator('#top-stories').getByText('No second source found',{exact:true}).count(),0);
      await page.getByRole('button',{name:'Close dialog'}).click();
    } finally {await context.close();}
  }
  console.log(JSON.stringify({rowLayouts:cases}));
} finally {await browser.close();}
