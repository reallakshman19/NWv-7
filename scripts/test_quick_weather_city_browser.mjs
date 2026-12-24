import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

// Browser-only release replay: maintain actual published forecast observations,
// synchronize capture metadata to Sections' later capture for deterministic age validation.
const weather = JSON.parse(readFileSync('public/data/weather_snapshot.json','utf8'));
const sections = JSON.parse(readFileSync('public/newsdata/sections_latest.json','utf8'));
const stamp = sections.fetchedAt + 50 * 60000;
weather.fetchedAt = stamp - 120000;
weather.generatedAt = new Date(weather.fetchedAt).toISOString();
for (const row of Object.values(weather)) if (row?.current) row.fetchedAt = weather.fetchedAt;
const root = process.env.NW_WEATHER_TEST_BASE || 'http://127.0.0.1:42985/';
const browser = await chromium.launch({executablePath:process.env.NW_BROWSER, headless:true});
try {
  for (const width of [320,390,1366]) {
    const context = await browser.newContext({viewport:{width,height:900},hasTouch:width<600,isMobile:width<600,serviceWorkers:'block'});
    try {
      await context.route('**/*', r => {
        const url = r.request().url();
        if (!url.startsWith(root)) return r.abort();
        if (new URL(url).pathname === new URL('data/weather_snapshot.json', root).pathname) {
          return r.fulfill({json:weather});
        }
        return r.continue();
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(stamp));
      await page.addInitScript(() => localStorage.setItem('dailyEventAI_settings',JSON.stringify({
        uiMode:'classic',homeExecution:'on-demand',fontSize:16,
        weather:{cities:['chennai','trichy','muscat'],activeCity:'muscat'},
      })));
      await page.goto(root+'?preferSnapshots=true#/',{waitUntil:'domcontentloaded'});
      const card=page.locator('[data-quick-weather]').first();
      await card.locator('.qw-weather-insight').waitFor({timeout:30000});
      await card.locator('.qw-active-city').getByText('Muscat',{exact:true}).waitFor();
      const chips=card.locator('[data-weather-city-strip]');
      const muscat=chips.getByRole('button',{name:/Select Muscat weather/});
      const chennai=chips.getByRole('button',{name:/Select Chennai weather/});
      assert.equal(await muscat.getAttribute('aria-current'),'true');
      assert.equal(await chips.locator('[aria-current=true] .wcs-chip__selected-mark:visible').count(),1);
      const bg = async btn => btn.evaluate(el => getComputedStyle(el).backgroundColor);
      assert.notEqual(await bg(muscat),await bg(chennai));
      const inStrip = await muscat.evaluate(el => {
        const a=el.getBoundingClientRect(), b=el.parentElement.getBoundingClientRect();
        return a.left>=b.left-2&&a.right<=b.right+2;
      });
      assert.equal(inStrip,true,'Restored city should be in view');
      assert.equal(await card.locator('.qw-current-summary strong').innerText(),Math.round(weather.muscat.current.temp)+'\u00b0C');
      await chennai.click();
      await card.locator('.qw-active-city').getByText('Chennai',{exact:true}).waitFor();
      assert.equal(await chennai.getAttribute('aria-current'),'true');
      assert.equal(await chips.locator('[aria-current=true]').count(),1);
      assert.equal(await card.locator('.qw-current-summary strong').innerText(),Math.round(weather.chennai.current.temp)+'\u00b0C');
      assert.equal(await page.getByText('WEATHER INSIGHT',{exact:true}).count(),0);
      const labels=await page.locator('.topline__label').allTextContents();
      if(width<600) assert.ok(labels.length,'Mobile trending section is visible');
      for(const label of labels) assert.match(label,/Trending now/);
      console.log(JSON.stringify({width,activeChip:true,restoredChipVisible:inStrip,citySwitch:true,summaryInsideQuickWeather:true,trendingLabels:labels}));
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
