// Measures every page of the built app at phone, tablet and PC size: sideways
// scroll, text size, touch targets, pictures, layout shift and what the bottom
// menu covers. It reads numbers from the page, so most questions need no picture.
//   node scripts/measure_mobile_layout.mjs                 writes artifacts/mobile-layout.json
//   node scripts/measure_mobile_layout.mjs --check         fails when a page breaks a limit below
//   LAYOUT_PAGES=main,planner LAYOUT_VIEWS=360             only these
//   LAYOUT_CSS='.grade-badge{display:none}'               tries a style before the pictures
//   LAYOUT_DIST=dist  LAYOUT_OUT=artifacts  LAYOUT_SHOTS=folder  LAYOUT_SHOT_PAGES=main
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const CHECK = process.argv.includes('--check');
const DIST = process.env.LAYOUT_DIST || 'dist', OUT = process.env.LAYOUT_OUT || 'artifacts';
const PORT = Number(process.env.LAYOUT_PORT || 4217), BASE = `http://127.0.0.1:${PORT}/NWv-7/`;
const list = name => (process.env[name] || '').split(',').filter(Boolean);

// The smallest text a phone may show, and the smallest area a finger must hit.
export const LIMITS = { text: 12, touch: 44 };

const tab = (row, index) => page => page.locator(`${row} > *`).nth(index).click({ timeout: 15000 });
export const PAGES = {
  main: { path: '/' },
  timeline: { path: '/', settings: { uiMode: 'timeline' } },
  'newspaper-home': { path: '/', settings: { uiMode: 'newspaper' } },
  insight: { path: '/insight' },
  'upahead-suggested': { path: '/up-ahead' },
  ...Object.fromEntries(['offers', 'releases', 'events', 'alerts', 'holidays', 'civics'].map((name, index) => [`upahead-${name}`, { path: '/up-ahead', open: tab('.ua-view-toggle', index + 1) }])),
  planner: { path: '/my-planner' },
  'planner-2': { path: '/my-planner', open: tab('.nw-tabs', 1) },
  'planner-3': { path: '/my-planner', open: tab('.nw-tabs', 2) },
  ...Object.fromEntries(['today', 'indices', 'stocks', 'funds', 'currency', 'news', 'portfolio'].map(name => [`market-${name}`, { path: `/market-s?tab=${name}` }])),
  weather: { path: '/weather' },
  newspaper: { path: '/newspaper' },
  hub: { path: '/tech-social' },
  settings: { path: '/settings' },
  ...Object.fromEntries(['ranking', 'keywords', 'weather', 'sources'].map(name => [`settings-${name}`, { path: `/settings?section=${name}` }])),
  following: { path: '/following' },
  refresh: { path: '/refresh' },
  more: { path: '/more' },
  'data-health': { path: '/data-health' },
};
const phone = (width, height) => ({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' });
export const VIEWS = {
  360: { options: phone(360, 740), settings: { theme: 'dark' } },
  390: { options: phone(390, 844), settings: { theme: 'light' } },
  768: { options: { ...phone(768, 1024), userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/604.1' }, settings: { theme: 'dark' } },
  1440: { options: { viewport: { width: 1440, height: 900 } }, settings: { theme: 'light', fontSize: 18 } },
  '360-ta': { options: phone(360, 740), settings: { theme: 'light', language: 'ta' } },
  '360-large': { options: phone(360, 740), settings: { theme: 'dark', fontSize: 34 } },
};

// Runs in the page.
async function measure(limits) {
  const round = value => Math.round(value * 10) / 10;
  const visible = node => {
    const box = node.getBoundingClientRect(), style = getComputedStyle(node);
    return box.width > 1 && box.height > 1 && node.checkVisibility() && style.visibility !== 'hidden' && style.opacity !== '0' && !node.closest('[aria-hidden="true"], [inert]')
      && !/inset\(50%\)/.test(style.clipPath);
  };
  const name = node => {
    const own = typeof node.className === 'string' && node.className.trim().split(/\s+/).slice(0, 2).join('.');
    if (own) return `${node.tagName.toLowerCase()}.${own}`;
    const parent = node.parentElement?.closest('[class]');
    return `${parent ? `.${String(parent.getAttribute('class')).trim().split(/\s+/)[0]} ` : ''}${node.tagName.toLowerCase()}`;
  };
  const tally = () => { const map = new Map(); return { add(key, detail) { const row = map.get(key) || { key, count: 0, ...detail }; row.count++; map.set(key, row); },
    top: count => [...map.values()].sort((a, b) => b.count - a.count).slice(0, count) }; };
  const width = document.documentElement.clientWidth, nav = document.querySelector('.bottom-nav--mobile');
  const scroller = node => { for (let up = node.parentElement; up && up !== document.body; up = up.parentElement) if (/auto|scroll/.test(getComputedStyle(up).overflowX) && up.scrollWidth > up.clientWidth + 1) return up; return null; };

  const outside = tally(), small = tally(), sizes = {}, families = {}, cut = tally();
  let letters = 0, smallLetters = 0;
  for (const node of document.body.querySelectorAll('*')) {
    if (node.closest('.bottom-nav__cycle[aria-hidden]') || !visible(node)) continue;
    const box = node.getBoundingClientRect();
    if ((box.right > width + 1 || box.left < -1) && !scroller(node) && !node.closest('svg') && !nav?.contains(node)) outside.add(name(node), { left: round(box.left), right: round(box.right) });
    const text = [...node.childNodes].filter(child => child.nodeType === 3).map(child => child.data.trim()).join(' ').trim();
    if (!text || node.closest('style, script, noscript')) continue;
    const style = getComputedStyle(node), size = round(parseFloat(style.fontSize) * (node.closest('svg') ? (node.getScreenCTM?.()?.a || 1) : 1));
    if (!size) continue;
    sizes[size] = (sizes[size] || 0) + text.length; letters += text.length;
    families[style.fontFamily.split(',')[0].replaceAll('"', '')] = (families[style.fontFamily.split(',')[0].replaceAll('"', '')] || 0) + text.length;
    if (size < limits.text) { smallLetters += text.length; small.add(`${name(node)} ${size}`, { text: text.slice(0, 40) }); }
    if (/hidden|clip/.test(style.overflowX) && style.textOverflow !== 'ellipsis' && style.webkitLineClamp === 'none' && node.scrollWidth > node.clientWidth + 2) cut.add(name(node), { text: text.slice(0, 40) });
  }

  const targets = tally(), unnamed = tally();
  let targetCount = 0, smallTargets = 0;
  for (const node of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=switch], [onclick]')) {
    if (!visible(node) || node.disabled) continue;
    const label = node.getAttribute('aria-label') || node.textContent?.trim() || node.title || node.labels?.[0]?.textContent.trim() || node.placeholder || node.getAttribute('aria-labelledby') || node.querySelector('img[alt]:not([alt=""])')?.alt;
    if (!label) unnamed.add(name(node), {});
    // A link inside a sentence follows its line, and a labelled box is pressed through its label.
    if (node.tagName === 'A' && getComputedStyle(node).display === 'inline' && [...node.parentElement.childNodes].some(child => child.nodeType === 3 && child.data.trim().length > 3)) continue;
    targetCount++;
    let box = node.getBoundingClientRect();
    const wrap = node.closest('label') || node.labels?.[0];
    if (wrap && /checkbox|radio/.test(node.type)) { const outer = wrap.getBoundingClientRect(); if (outer.height > box.height) box = outer; }
    if (box.width >= limits.touch - .5 && box.height >= limits.touch - .5) continue;
    // A pseudo element can widen the pressed area beyond the drawn box.
    node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    box = (wrap && /checkbox|radio/.test(node.type) ? wrap : node).getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2, hit = (dx, dy) => { const found = document.elementFromPoint(x + dx, y + dy); return Boolean(found && (node.contains(found) || wrap?.contains(found))); };
    const reach = (dx, dy) => { let far = 0; while (far < limits.touch / 2 && hit(dx * (far + 1), dy * (far + 1))) far++; return far; };
    const wide = Math.max(box.width, reach(1, 0) + reach(-1, 0) + 1), high = Math.max(box.height, reach(0, 1) + reach(0, -1) + 1);
    if (wide >= limits.touch - 1 && high >= limits.touch - 1) continue;
    smallTargets++;
    targets.add(name(node), { w: Math.round(wide), h: Math.round(high), text: String(label || '').slice(0, 30) });
  }

  // Lazy pictures load only near the screen.
  for (let top = 0, end = Math.min(document.documentElement.scrollHeight, 16000); top < end; top += innerHeight) { scrollTo({ top, behavior: 'instant' }); await new Promise(done => setTimeout(done, 120)); }
  await new Promise(done => setTimeout(done, 700));
  const pictures = { total: 0, missing: [], noAlt: 0, noSpace: tally(), cropped: tally(), stretched: tally() };
  for (const image of document.images) {
    if (image.closest('.bottom-nav') || getComputedStyle(image).display === 'none') continue;
    const box = image.getBoundingClientRect();
    pictures.total++;
    if (!image.hasAttribute('alt')) pictures.noAlt++;
    if (image.complete && !image.naturalWidth) { pictures.missing.push(`${name(image)} ${image.currentSrc.slice(0, 90)}`); continue; }
    if (!image.naturalWidth || box.width < 24) continue;
    const style = getComputedStyle(image), natural = image.naturalWidth / image.naturalHeight, shown = box.width / box.height;
    if (style.aspectRatio === 'auto' && !image.getAttribute('height')) {
      const declared = style.height; image.style.display = 'none'; const free = getComputedStyle(image).height; image.style.display = '';
      if (free === 'auto' || free === declared && free === 'auto') pictures.noSpace.add(name(image), {});
    }
    const kept = Math.min(natural / shown, shown / natural);
    if (style.objectFit === 'cover' && kept < .7) pictures.cropped.add(name(image), { kept: round(kept), shown: round(shown), natural: round(natural) });
    if (style.objectFit === 'fill' && kept < .9) pictures.stretched.add(name(image), { shown: round(shown), natural: round(natural) });
  }

  // Sections get their real height only once they come near, so the end moves.
  for (let tries = 0; tries < 6; tries++) { scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); await new Promise(done => setTimeout(done, 150)); }
  let covered = null;
  if (nav) {
    const top = nav.getBoundingClientRect().top;
    for (const node of document.querySelectorAll('#root a, #root button, #root p, #root h2, #root h3, #root li, #root small')) {
      const box = node.getBoundingClientRect();
      if (!visible(node) || nav.contains(node) || box.bottom <= top + 2 || box.top > innerHeight) continue;
      let fixed = false; for (let up = node; up; up = up.parentElement) if (/fixed|sticky/.test(getComputedStyle(up).position) || (up !== document.body && up.id !== 'root' && /auto|scroll/.test(getComputedStyle(up).overflowY))) fixed = true;
      if (!fixed) covered = { node: name(node), by: round(box.bottom - top), text: node.textContent.trim().slice(0, 40) };
    }
  }
  const layout = window.__layout || {};
  scrollTo({ top: 0, behavior: 'instant' });
  return { mode: document.documentElement.dataset.layoutMode, page: document.documentElement.scrollWidth, width, tall: document.documentElement.scrollHeight, h1: document.querySelectorAll('h1').length,
    outside: outside.top(8), cut: cut.top(6), letters, smallLetters, small: small.top(14), sizes, families, targetCount, smallTargets, targets: targets.top(22), unnamed: unnamed.top(8),
    pictures: { ...pictures, missing: pictures.missing.slice(0, 6), missingCount: pictures.missing.length, noSpace: pictures.noSpace.top(8), cropped: pictures.cropped.top(8), stretched: pictures.stretched.top(6) },
    covered, shift: round((layout.shift || 0) * 100) / 100, shifts: (layout.shifts || []).slice(0, 6), paint: Math.round(layout.paint || 0), fonts: [...document.fonts].filter(font => font.status === 'loaded').map(font => `${font.family} ${font.weight}`) };
}

// Words that fail WCAG AA contrast against the colours painted behind them.
function contrast() {
  const parse = text => { const match = text.match(/[\d.]+/g)?.map(Number); if (!match) return null; const scale = /^color\(srgb/.test(text) ? 255 : 1; return [match[0] * scale, match[1] * scale, match[2] * scale, match[3] ?? 1]; };
  const over = (top, under) => [0, 1, 2].map(at => top[at] * top[3] + under[at] * (1 - top[3])).concat(1);
  const light = ([r, g, b]) => [r, g, b].map(value => value / 255).map(value => (value <= .03928 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)).reduce((sum, value, at) => sum + value * [.2126, .7152, .0722][at], 0);
  const found = new Map(); let checked = 0, skipped = 0;
  for (const node of document.body.querySelectorAll('*')) {
    const text = [...node.childNodes].filter(child => child.nodeType === 3).map(child => child.data.trim()).join(' ').trim();
    const box = node.getBoundingClientRect(), style = getComputedStyle(node);
    if (!/[\p{L}\p{N}]/u.test(text) || box.width < 2 || style.visibility === 'hidden' || node.closest('[aria-hidden=true], svg, [disabled]')) continue;
    const layers = []; let picture = false;
    for (let up = node; up; up = up.parentElement) { const own = getComputedStyle(up); if (own.backgroundImage !== 'none' && up !== document.body) picture = true; const color = parse(own.backgroundColor); if (color?.[3]) layers.push(color); if (color?.[3] === 1) break; }
    if (picture) { skipped++; continue; } checked++;
    let back = [255, 255, 255, 1]; for (const layer of layers.reverse()) back = over(layer, back);
    const ink = parse(style.color); if (!ink) continue;
    const a = light(over(ink, back)), b = light(back), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    const big = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700);
    if (ratio >= (big ? 3 : 4.5)) continue;
    const key = `${node.tagName.toLowerCase()}.${String(node.getAttribute('class') || node.parentElement?.getAttribute('class') || '').trim().split(/\s+/)[0]}`;
    const row = found.get(key) || { key, count: 0, ratio: Math.round(ratio * 10) / 10, text: text.slice(0, 30) }; row.count++; found.set(key, row);
  }
  return { checked, skipped, weak: [...found.values()].sort((a, b) => b.count - a.count).slice(0, 14) };
}

const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort', '--base', '/NWv-7/', '--outDir', DIST], { stdio: 'ignore' });
const results = {};
let browser;
try {
  for (let tries = 0; ; tries++) { try { if ((await fetch(BASE)).ok) break; } catch { /* not up yet */ } if (tries > 60) throw new Error('The preview did not start'); await new Promise(done => setTimeout(done, 250)); }
  browser = await chromium.launch({ channel: process.env.NW_BROWSER_CHANNEL || undefined });
  const views = list('LAYOUT_VIEWS').length ? list('LAYOUT_VIEWS') : Object.keys(VIEWS), pages = list('LAYOUT_PAGES').length ? list('LAYOUT_PAGES') : Object.keys(PAGES);
  const queue = views.flatMap(view => pages.map(page => [view, page]));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [view, key] = job, spec = PAGES[key], { options, settings } = VIEWS[view], errors = [];
      const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Muscat', ...options });
      await context.addInitScript(stored => {
        localStorage.setItem('dailyEventAI_settings', JSON.stringify(stored));
        // What a reader of the live app sees. A local server shows the maintenance controls by itself.
        localStorage.setItem('newsapp.diagnostics.visible', 'off');
        const layout = window.__layout = { shift: 0, shifts: [], paint: 0 };
        new PerformanceObserver(entries => entries.getEntries().forEach(entry => { if (entry.hadRecentInput) return; layout.shift += entry.value;
          if (entry.value > .01) layout.shifts.push({ by: Math.round(entry.value * 1000) / 1000, at: Math.round(entry.startTime), node: (entry.sources || []).slice(0, 4).map(({ node, previousRect, currentRect }) => `${String(node?.className || node?.nodeName || '').slice(0, 40)} ${Math.round(previousRect.top)}+${Math.round(previousRect.height)}>${Math.round(currentRect.top)}+${Math.round(currentRect.height)}`).join(' ; ') }); })).observe({ type: 'layout-shift', buffered: true });
        new PerformanceObserver(entries => entries.getEntries().forEach(entry => { layout.paint = entry.startTime; })).observe({ type: 'largest-contentful-paint', buffered: true });
      }, { fontSize: 26, ...settings, ...spec.settings });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(String(error).slice(0, 160)));
      try {
        await page.goto(`${BASE}#${spec.path}`, { waitUntil: 'load', timeout: 45000 });
        await page.waitForFunction(() => document.querySelector('.app-shell') && !document.querySelector('.route-loader'), null, { timeout: 30000 });
        await page.waitForTimeout(4500);
        if (process.env.LAYOUT_CSS) await page.addStyleTag({ content: process.env.LAYOUT_CSS });
        if (spec.open) { await spec.open(page); await page.waitForTimeout(1200); }
        if (process.env.LAYOUT_SHOTS && (!list('LAYOUT_SHOT_PAGES').length || list('LAYOUT_SHOT_PAGES').includes(key))) {
          await fs.mkdir(process.env.LAYOUT_SHOTS, { recursive: true });
          await page.screenshot({ path: `${process.env.LAYOUT_SHOTS}/${key}-${view}.jpg`, type: 'jpeg', quality: 62, scale: 'css' });
        }
        const weak = await page.evaluate(contrast);
        (results[view] ||= {})[key] = { ...await page.evaluate(measure, LIMITS), contrast: weak.weak, contrastChecked: [weak.checked, weak.skipped], errors };
      } catch (error) { (results[view] ||= {})[key] = { failed: String(error).slice(0, 200), errors }; }
      await context.close();
    }
  }));
} finally { await browser?.close(); preview.kill(); }

await fs.mkdir(OUT, { recursive: true });
await fs.writeFile(`${OUT}/mobile-layout.json`, JSON.stringify(results));
const broken = [];
for (const [view, pages] of Object.entries(results)) for (const [key, row] of Object.entries(pages)) {
  const where = `${key} at ${view}`;
  if (row.failed) { broken.push(`${where}: did not open, ${row.failed}`); continue; }
  console.log(`${view.padEnd(9)} ${key.padEnd(20)} over ${String(row.page - row.width).padStart(4)} | outside ${String(row.outside.length).padStart(2)} | <${LIMITS.text}px ${String(Math.round(100 * row.smallLetters / (row.letters || 1))).padStart(3)}% | small targets ${String(row.smallTargets).padStart(3)}/${String(row.targetCount).padEnd(3)} | pictures ${row.pictures.total} missing ${row.pictures.missingCount} | shift ${row.shift} | paint ${row.paint} | contrast ${row.contrast.length} | covered ${row.covered ? row.covered.by : 0}`);
  if (row.page > row.width + 1) broken.push(`${where}: scrolls sideways by ${row.page - row.width}px, ${row.outside[0]?.key}`);
  if (row.mode === 'desktop') continue;
  if (row.smallLetters) broken.push(`${where}: text below ${LIMITS.text}px, ${row.small[0].key} "${row.small[0].text}"`);
  if (row.smallTargets) broken.push(`${where}: ${row.smallTargets} touch targets below ${LIMITS.touch}px, ${row.targets[0].key} ${row.targets[0].w}x${row.targets[0].h}`);
  if (row.covered) broken.push(`${where}: the bottom menu covers ${row.covered.node}`);
}
if (CHECK && broken.length) { console.error(broken.join('\n')); process.exitCode = 1; }
