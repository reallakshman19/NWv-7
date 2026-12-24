import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.BREAKING_TEST_BASE || 'http://127.0.0.1:42979/';
const { fetchedAt } = JSON.parse(await readFile('public/newsdata/breaking_latest.json', 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.NW_BROWSER, headless: true });
let cases = 0;
try {
    for (const mode of ['classic', 'timeline', 'newspaper']) {
        const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: 'block' });
        try {
            const page = await context.newPage();
            await page.clock.setFixedTime(new Date(fetchedAt + 45 * 60_000));
            await page.addInitScript(mode => {
                localStorage.setItem('dailyEventAI_settings', JSON.stringify({
                    uiMode: mode, homeExecutionPolicy: 'on-demand', fontSize: 16,
                    timeline: { hours: 48 }, newspaper: { hours: 48 },
                }));
            }, mode);
            await context.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
            await page.goto(base + '?preferSnapshots=true#/', { waitUntil: 'domcontentloaded' });
            const banner = page.getByRole('region', { name: 'Breaking news' });
            const headline = banner.locator('.breaking-news-banner__lead .breaking-news-banner__headline');
            await headline.waitFor({ timeout: 45_000 });
            const fullTitle = await headline.innerText();
            assert.ok(fullTitle.includes(' '));
            const toggle = page.getByRole('group', { name: /data fetch mode/i });
            const hybrid = toggle.getByRole('button', { name: 'Hybrid' });
            assert.equal(await hybrid.getAttribute('aria-pressed'), 'true');
            assert.equal(await hybrid.locator('.fmt-active-icon:visible').count(), 1);
            for (const [viewport, column, font, stacked] of [
                [1366, 900, 16, false], [1366, 464, 16, true], [1366, 464, 32, true],
                [390, null, 16, true], [320, null, 32, true],
            ]) {
                await page.setViewportSize({ width: viewport, height: 900 });
                await banner.evaluate((el, { column, font }) => {
                    el.closest('.breaking-news-frame').style.maxInlineSize = column ? column + 'px' : '';
                    document.documentElement.style.setProperty('--text-size', font + 'px');
                }, { column, font });
                const disclosure = banner.getByRole('button', { name: /more|details/i });
                if (stacked) {
                    assert.equal(await headline.evaluate(h => getComputedStyle(h).webkitLineClamp), '3');
                    await disclosure.click();
                }
                const g = await banner.evaluate(el => {
                    const border = el.getBoundingClientRect();
                    const headline = el.querySelector('.breaking-news-banner__headline');
                    const title = headline.getBoundingClientRect();
                    const badge = el.querySelector('.breaking-news-banner__header').getBoundingClientRect();
                    const controls = el.querySelector('.breaking-news-banner__controls').getBoundingClientRect();
                    const h = getComputedStyle(headline);
                    return {
                        title: headline.innerText, clamp: h.webkitLineClamp,
                        lines: title.height / parseFloat(h.lineHeight), titleTop: title.top,
                        room: title.width / border.width, overflow: el.scrollWidth - el.clientWidth,
                        headerBottom: Math.max(badge.bottom, controls.bottom),
                        headerIntersectsControls: controls.width > 0 && controls.height > 0 &&
                            badge.right > controls.left + 1 && badge.left < controls.right - 1 &&
                            badge.bottom > controls.top + 1 && badge.top < controls.bottom - 1,
                        controlsRight: controls.right, cardRight: border.right,
                    };
                });
                assert.equal(g.title, fullTitle);
                assert.equal(g.clamp, 'none');
                assert.equal(g.headerIntersectsControls, false, 'The disclosure must not cover either evidence icon');
                assert.ok(g.lines < 15 && g.overflow <= 1 && g.controlsRight < g.cardRight, JSON.stringify({ mode, viewport, column, font, g }));
                if (stacked) assert.ok(g.room > .85 && g.titleTop >= g.headerBottom - 1, 'Headline takes the full row below controls');
                else assert.ok(g.titleTop < g.headerBottom, 'Wide banner keeps the lead in the header row');
                if (stacked) await banner.getByRole('button', { name: 'Show less' }).click();
                cases++;
            }
            const more = banner.getByRole('button', { name: /more/ });
            if (await more.count()) {
                assert.equal(await more.getAttribute('aria-expanded'), 'false');
                await more.click();
                assert.equal(await banner.getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded'), 'true');
                assert.ok(await banner.getByRole('list').getByRole('listitem').count());
                await banner.getByRole('button', { name: 'Show less' }).click();
                assert.equal(await banner.getByRole('list').count(), 0);
            }
            await banner.getByRole('button', { name: 'Sources' }).click();
            await page.getByRole('dialog', { name: 'Sources' }).waitFor();
            await page.getByRole('button', { name: 'Close review' }).click();
            const viewsButton = banner.getByRole('button', { name: /^Other views/ });
            if (await viewsButton.isEnabled()) {
                await viewsButton.click();
                await page.getByRole('dialog', { name: 'Other views' }).waitFor();
                await page.keyboard.press('Escape');
                await page.getByRole('dialog', { name: 'Other views' }).waitFor({ state: 'hidden' });
            } else {
                assert.match(await viewsButton.getAttribute('aria-label'), /no distinct viewpoints/);
            }
            // The narrowest phones show the active mode by its fill alone.
            await page.setViewportSize({ width: 1366, height: 900 });
            await toggle.getByRole('button', { name: 'Live' }).click();
            const live = toggle.getByRole('button', { name: 'Live', pressed: true });
            await live.waitFor();
            assert.equal(await live.locator('.fmt-active-icon:visible').count(), 1);
        } finally { await context.close(); }
    }
    console.log(JSON.stringify({ layouts: cases, reviewAndModeJourneys: 3 }));
} finally { await browser.close(); }
