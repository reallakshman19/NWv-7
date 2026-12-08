import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

if (process.platform === 'win32') assert.equal(path.parse(process.cwd()).root.toLowerCase(), 'd:\\', 'Browser workspace must be D:');
const base = 'http://127.0.0.1:4221';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4221', '--strictPort', '--base', '/'], {stdio: 'inherit'});
let browser;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
        try { if ((await fetch(base)).ok) { ready = true; break; } } catch { /* Starting. */ }
        await sleep(500);
    }
    assert.ok(ready, 'Vite ready');
    const executablePath = process.env.NW_CHROME_BINARY;
    browser = await chromium.launch({headless: true, executablePath});
    for (const width of [1366, 390, 320]) {
        const context = await browser.newContext({viewport: {width, height: 800}, serviceWorkers: 'block', hasTouch: width < 640});
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.clock.install();
        await page.goto(base + '/scripts/fixtures/breaking-browser.html', {waitUntil: 'commit'});
        await page.addStyleTag({content: width < 640 ? 'html { font-size: 26px }' : 'html { font-size: 18px }'});
        const banner = page.getByRole('region', {name: 'Breaking news'});
        const headline = banner.getByRole('link', {name: 'Breaking one', exact: true});
        const more = banner.getByRole('button', {name: '+2 more', exact: true});
        await headline.waitFor({timeout: 60000});
        const collapsed = await banner.boundingBox();
        assert.ok(collapsed.height <= (width < 640 ? 100 : 46), `Collapsed height at ${width}: ${collapsed.height}`);
        assert.equal(await banner.getByRole('link').count(), 1, 'Only the lead is exposed before opening');
        assert.equal(await headline.getAttribute('href'), 'https://example.com/one');
        await banner.getByRole('button', {name: 'Sources', exact: true}).click();
        const review = page.getByRole('dialog', {name: 'Sources', exact: true});
        await review.waitFor({state: 'visible'});
        assert.equal(await review.getByRole('link', {name: 'Breaking one'}).getAttribute('href'), 'https://example.com/one');
        assert.ok(await review.getByText('No additional linked report is available in this review.').isVisible());
        await page.keyboard.press('Escape');
        await review.waitFor({state: 'hidden'});
        const sourceButton = banner.getByRole('button', {name: 'Sources', exact: true});
        assert.equal(await sourceButton.evaluate(el => el === document.activeElement), true);
        const viewButton = banner.getByRole('button', {name: 'Other views', exact: true});
        await viewButton.click();
        const views = page.getByRole('dialog', {name: 'Other views', exact: true});
        await views.getByText('No distinct viewpoint found in the available coverage.').waitFor();
        assert.equal(await views.getByRole('link').count(), 0);
        await page.keyboard.press('Escape');
        await views.waitFor({state: 'hidden'});
        assert.equal(await viewButton.evaluate(el => el === document.activeElement), true);

        await page.clock.fastForward(15_000);
        assert.ok(await headline.isVisible(), 'Lead must not rotate while being read');

        await more.focus();
        await page.keyboard.press('Enter');
        const less = banner.getByRole('button', {name: 'Show less', exact: true});
        assert.equal(await less.getAttribute('aria-expanded'), 'true');
        const listId = (await less.getAttribute('aria-controls')).split(' ').at(-1);
        assert.equal(await banner.getByRole('list').getAttribute('id'), listId);
        assert.deepEqual(await banner.getByRole('link').allTextContents(), ['Breaking one', 'Breaking two', 'Breaking three']);
        const secondRow = banner.getByRole('listitem').nth(0);
        await secondRow.getByRole('button', {name: 'Sources', exact: true}).click();
        await review.getByRole('link', {name: 'Breaking two', exact: true}).waitFor();
        assert.equal(await review.getByRole('link', {name: 'Breaking one', exact: true}).count(), 0);
        await page.keyboard.press('Escape');
        await review.waitFor({state: 'hidden'});
        assert.ok((await banner.boundingBox()).height > collapsed.height);
        await less.press('Space');
        assert.equal(await more.getAttribute('aria-expanded'), 'false');
        assert.equal(await banner.getByRole('link').count(), 1);

        const longTitle = 'A lengthy breaking headline must still remain readable at the narrowest phone width without horizontal scrolling';
        await page.evaluate(title => window.setBreakingRows([title, 'two']), longTitle);
        await banner.getByRole('link', {name: 'Breaking ' + longTitle}).waitFor();
        const overflow = await banner.evaluate(el => [el, ...el.querySelectorAll('a, span, button')].some(node => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== 'inline'));
        assert.equal(overflow, false, `Horizontal overflow at ${width}`);

        if (width < 640) {
            await page.evaluate(title => window.setBreakingRows([title]), longTitle);
            const details = banner.getByRole('button', {name: 'Details', exact: true});
            await details.waitFor();
            const longLead = banner.getByRole('link', {name: 'Breaking ' + longTitle});
            const clipped = await longLead.boundingBox();
            await details.click();
            assert.ok((await longLead.boundingBox()).height > clipped.height, 'Opening details reveals the full long headline, even for one story');
            await banner.getByRole('button', {name: 'Show less', exact: true}).click();
        }

        await page.evaluate(() => window.setBreakingRows(['one']));
        await headline.waitFor();
        if (width >= 640) await banner.getByRole('button', {name: 'Details', exact: true}).waitFor({state: 'hidden'});
        assert.equal(await banner.getByRole('link').count(), 1);
        await page.evaluate(() => window.setAttributedBreakingRow());
        await banner.getByRole('link',{name:'Waterfront road closure plan changes traffic'}).waitFor();
        assert.equal(await viewButton.getAttribute('data-empty'), 'false');
        await viewButton.click();
        await views.getByText('Residents Association', { exact: true }).waitFor();
        assert.equal(await views.getByRole('link').getAttribute('href'), 'https://example.com/attributed');
        await page.keyboard.press('Escape');
        await views.waitFor({state: 'hidden'});
        await page.evaluate(() => window.setBreakingRows([]));
        await banner.waitFor({state: 'detached'});
        assert.deepEqual(errors, []);
        console.log(`Breaking News: ${width}px, ${collapsed.height}px collapsed; stable lead, keyboard disclosure, resize and empty state passed`);
        await context.close();
    }

    const main = await readFile('src/pages/MainPage.jsx', 'utf8');
    assert.ok(main.indexOf('<BreakingNews items={breakingNews} />') < main.indexOf('<DataStateBoundary'));
    assert.equal((main.match(/<BreakingNews items=\{breakingNews\} \/>/g) || []).length, 1);
} finally { await browser?.close(); server.kill(); }