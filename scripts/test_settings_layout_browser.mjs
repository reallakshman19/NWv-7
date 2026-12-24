import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.NW_SETTINGS_TEST_BASE || 'http://127.0.0.1:42983/';
const browser = await chromium.launch({ executablePath: process.env.NW_BROWSER, headless: true });
let layouts = 0, sections = 0;
try {
  for (const [width, height, font] of [[320,760,16],[320,760,34],[390,800,26],[690,820,34],[1366,900,16],[1880,840,34]]) {
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
    try {
      const page = await context.newPage();
      await page.addInitScript(fontSize => localStorage.setItem('dailyEventAI_settings', JSON.stringify({ uiMode:'newspaper', fontSize, homeExecution:'on-demand' })), font);
      await page.goto(base + '#/settings', { waitUntil: 'domcontentloaded' });
      const sidebar = page.getByRole('navigation', { name: 'Settings sections' });
      await sidebar.waitFor({ timeout: 45000 });
      await page.evaluate(fontSize => { document.documentElement.style.setProperty('--text-size', fontSize + 'px'); }, font);
      const layout = await sidebar.evaluate(el => {
        const content = el.parentElement.querySelector('.settings-scroll-area');
        const clippedNav = [...el.querySelectorAll('button')].filter(b => {
          const rect = b.getBoundingClientRect(), box = el.getBoundingClientRect();
          const label = b.querySelector('.settings-tab-label');
          const icon = b.querySelector('.settings-tab-icon');
          return rect.left < box.left - 1 || rect.right > box.right + 1 || label.scrollWidth > label.clientWidth + 1 ||
            icon.getBoundingClientRect().height > rect.height + 1;
        }).map(b => b.innerText);
        return { pageOverflow: document.documentElement.scrollWidth - innerWidth, contentOverflow:content.scrollWidth-content.clientWidth, clippedNav };
      });
      assert.ok(layout.pageOverflow <= 1 && layout.contentOverflow <= 1, JSON.stringify({ width,font,layout }));
      assert.deepEqual(layout.clippedNav, [], JSON.stringify({ width,font }));
      const mode = page.getByLabel('Home Layout', { exact: true });
      await mode.selectOption('timeline');
      assert.equal(await mode.inputValue(), 'timeline');
      await mode.selectOption('newspaper');
      assert.equal(await mode.inputValue(), 'newspaper');
      const overlap = await page.getByLabel('Home Layout', { exact: true }).evaluate(el => {
        const row = el.closest('.settings-item'), label = row.querySelector('label'), help = row.querySelector('small');
        const b = row.getBoundingClientRect();
        return el.getBoundingClientRect().right > b.right + 1 || label.getBoundingClientRect().bottom > help.getBoundingClientRect().top + 1;
      });
      assert.equal(overlap,false);
      layouts++;
      for (const section of ['General','Ranking','Keywords','Weather','Sources','Market records','Sandbox','Advanced','Debug']) {
        const tab = sidebar.getByRole('button', { name: section, exact: true });
        await tab.click();
        assert.equal(await tab.getAttribute('aria-current'), 'true');
        const over = await page.locator('.settings-scroll-area').evaluate(el => {
          const visibleWidth = el.getBoundingClientRect().right;
          return [...el.querySelectorAll('select,input:not([type="hidden"]),textarea,legend')].filter(c => {
            if (!c.getClientRects().length || c.closest('[hidden]')) return false;
            const right = c.getBoundingClientRect().right;
            const region = c.closest('.settings-tab-content');
            return right > visibleWidth + 1 || (region && right > region.getBoundingClientRect().right + 1 && getComputedStyle(region).overflowX === 'hidden');
          }).map(c=>c.getAttribute('aria-label') || c.outerHTML.slice(0,100));
        });
        assert.deepEqual(over, [], JSON.stringify({ width,font,section }));
        sections++;
      }
    } finally { await context.close(); }
  }
  console.log(JSON.stringify({layouts,sections}));
} finally { await browser.close(); }
