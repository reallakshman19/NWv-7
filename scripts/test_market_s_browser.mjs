/**
 * Market_S on the production build, in a real browser.
 *   1. Every sub-tab at four screen sizes: numbers, layout, words, tap targets, page length.
 *   2. Every source blocked, silent, corrupted and wrongly dated in turn: the next
 *      source appears, or the old value stays.
 *   3. Provider boxes that stay blank are replaced within seconds, and at once on the next visit.
 *      The Refresh button stays in view, shows that it works, and renews only the open view.
 *   4. Every provider blocked, or the phone offline: one line says so, and index funds show the last close.
 *      Opened once, the app opens again without a connection, with its figures and every tab.
 *   5. Links to the two retired Market pages land on the matching tab.
 * No outside site is contacted. Every reply is made here and every price is made up.
 * Run `npm run build` first. Options: --shots <folder>, --only <views|faults|boxes|gone|shared|links>.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from 'playwright';

const option = name => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : null; };
const SHOTS = option('shots'), ONLY = option('only');
const PORT = 4196, BASE = `http://127.0.0.1:${PORT}/`;
const START = Date.parse('2026-12-22T06:00:00Z'); // Tuesday 11:30 in India, NSE open
const DAY = 86_400_000;
const iso = at => new Date(at).toISOString().slice(0, 10);
const FUNDS = { 122639: ['Sample Flexi Cap Fund - Direct Plan - Growth', 'INF000000001'], 125497: ['Sample Small Cap Fund - Direct Plan - Growth', 'INF000000002'], 120716: ['UTI Nifty 50 Index Fund - Growth Option- Direct', 'INF000000003'], 118550: ['Sample Large Cap Fund - Direct Plan - Growth', 'INF000000004'] };
/** The reader's own at the start. The last one is only in the shared list. */
const OWN_FUNDS = Object.keys(FUNDS).filter(code => code !== '118550');

const VIEWS = [
  ['today', ''], ['india', '?tab=indices'], ['sectors', '?tab=indices&sub=sectors'], ['world', '?tab=indices&sub=world'],
  ['my-list', '?tab=stocks'], ['research', '?tab=stocks&sub=research&key=RELIANCE'], ['screener', '?tab=stocks&sub=screener'],
  ['my-funds', '?tab=funds'], ['find', '?tab=funds&sub=find&key=122639'], ['compare', '?tab=funds&sub=compare'],
  ['rates', '?tab=currency'], ['gold', '?tab=currency&sub=gold'], ['economy', '?tab=currency&sub=economy'],
  ['headlines', '?tab=news'], ['ipo', '?tab=news&sub=ipo'], ['calendar', '?tab=news&sub=calendar'],
  ['holdings', '?tab=portfolio'], ['calculators', '?tab=portfolio&sub=calculators'], ['cash-plan', '?tab=portfolio&sub=calculators&key=cash'],
  ['status', '?status=1'],
];
/** Old address after #/markets or #/market-new, and where it must land. */
const OLD_ADDRESSES = ['#/markets', '#/market-new', '#/market-old', '#/market-classic'];
const OLD_LINKS = [
  ['', '/market-s'], ['?view=overview', '/market-s'], ['?view=overview&preview=today', '/market-s'], ['?view=nonsense', '/market-s'],
  ['?view=indices', '/market-s?tab=indices'], ['?view=indices&key=nifty-50', '/market-s?tab=indices'],
  ['?view=equity', '/market-s?tab=stocks'], ['?view=equity&key=NSE%3ARELIANCE', '/market-s?tab=stocks&sub=research&key=RELIANCE'],
  ['?view=funds', '/market-s?tab=funds'], ['?view=funds&key=FUND%3A122639', '/market-s?tab=funds&sub=find&key=122639'],
  ['?view=portfolio', '/market-s?tab=portfolio'], ['?view=lab', '/market-s?tab=portfolio&sub=calculators'],
  ['?view=currency', '/market-s?tab=currency'], ['?view=currency-macro&pair=USD%2FINR', '/market-s?tab=currency'],
  ['?view=ipo-events', '/market-s?tab=news&sub=ipo'], ['?view=health', '/market-s?status=1'],
  ['?view=reports', '/settings?section=market-records'], ['?view=catalog', '/settings?section=market-records'],
];
const SIZES = [
  { name: 'phone', width: 390, height: 844, phone: true }, { name: 'small-phone', width: 360, height: 740, phone: true },
  { name: 'tablet', width: 820, height: 1180, phone: true }, { name: 'desktop', width: 1440, height: 900 },
];
// A PC is denser. A phone and a tablet use the sizes of every other page: .75, .86, 1 and 1.35.
const textSizes = size => (size.width >= 1024 ? [12, 14, 18, 28] : [14, 15, 18, 24]);
const BROKEN = /[Uu]navailable|Enable Live Feeds|undefined|\bNaN\b|\[object|Invalid Date/;
const FORBIDDEN = /upstox|nseindia|amfiindia|bseindia|localhost|127\.0\.0\.1:(?!4196)/i;

const PROVIDERS = ['www.plenitude.co.in', 's.tradingview.com', 'alphatradeai.in', 'trendlyne.com'];

const SUBJECTS = ['Nifty slips as banks fall', 'Rupee gains against the dollar', 'Gold price climbs again', 'RBI keeps repo rate', 'Mutual funds see inflows', 'Crude oil drops on supply', 'IPO calendar fills up', 'Smallcap rally pauses today', 'GST receipts rise sharply', 'Exports grow in November', 'Silver touches fresh peak'];
/** Made-up replies for one browser window. `mode` decides how the first source of each number misbehaves. */
function replies() {
  const state = { base: START, began: Date.now(), mode: 'ok', boxes: 'ok', asked: [] };
  const now = () => state.base + Date.now() - state.began;
  state.now = now;
  const usd = at => { const wave = Math.sin(at / DAY / 3); return { INR: 90 + wave, OMR: 0.3845, EUR: 0.9 + wave / 100, GBP: 0.75, AED: 3.6725, SAR: 3.75, QAR: 3.64, KWD: 0.307, BHD: 0.376, SGD: 1.3, JPY: 150, CNY: 7.1, CHF: 0.85, AUD: 1.5, CAD: 1.37, XAU: 1 / (3000 + 20 * wave), XAG: 1 / 40, XPT: 1 / 1200 }; };
  const lower = rates => Object.fromEntries(Object.entries(rates).map(([code, rate]) => [code.toLowerCase(), rate]));
  const lastWeekday = at => { let day = at; while ([0, 6].includes(new Date(day).getUTCDay())) day -= DAY; return day; };
  // A NAV exists for yesterday, never for today.
  const nav = (code, at) => {
    const rows = [];
    for (let back = 1; back <= 1500; back += 1) { const day = at - back * DAY; if (![0, 6].includes(new Date(day).getUTCDay())) rows.push([iso(day), Number((Number(code) % 97 + 50) * 1.0003 ** (1500 - back) * (back === 1 && !FUNDS[code] ? 1 + (Number(code) % 11 - 5) / 1000 : 1)).toFixed(4)]); }
    return rows;
  };
  const stories = (site, count, at) => Array.from({ length: count }, (_, index) => ({
    title: index === 0 ? 'Reliance Industries sample story shared by several outlets' : SUBJECTS[(index + site.length) % SUBJECTS.length] + ' ' + site.split('.').at(-2) + ' ' + index,
    link: `https://${site}/market/story-${index}`, at: at - (index * 37 + 5) * 60_000,
  }));
  const siteOf = url => ({ 'pulse.zerodha.com': 'www.business-standard.com' }[new URL(url).hostname] ?? new URL(url).hostname);

  const make = {
    'api.frankfurter.dev': (_, at) => Array.from({ length: 45 }, (_unused, back) => at - back * DAY).flatMap(day => Object.entries(usd(day)).map(([quote, rate]) => ({ date: iso(day), base: 'USD', quote, rate }))),
    'open.er-api.com': (_, at) => ({ result: 'success', base_code: 'USD', time_last_update_unix: Math.floor(at / DAY) * 86_400, rates: usd(at) }),
    'latest.currency-api.pages.dev': (_, at) => ({ date: iso(at), usd: lower(usd(at)) }),
    'api.gold-api.com': (url, at) => { const symbol = url.pathname.split('/').at(-1); return { symbol, currency: 'USD', price: { XAU: 3010, XAG: 40.2, XPT: 1210, HG: 5.1 }[symbol], updatedAt: new Date(at - 5_000).toISOString() }; },
    'data-api.binance.vision': (url, at) => JSON.parse(url.searchParams.get('symbols')).map((symbol, index) => ({ symbol, lastPrice: String(50_000 / (index + 1)), priceChangePercent: '1.25', closeTime: at })),
    'api.coinbase.com': () => ({ data: { currency: 'USD', rates: { BTC: '0.0000201', ETH: '0.00004', SOL: '0.00006' } } }),
    'stats.bis.org': (_, at) => `FREQ,REF_AREA,TIME_PERIOD,OBS_VALUE\nD,IN,${iso(at - 4 * DAY)},6.1\nD,US,${iso(at - 4 * DAY)},4.1\n`,
    'api.worldbank.org': (_, at) => { const year = new Date(at).getUTCFullYear(); return [{}, [{ countryiso3code: 'IND', date: String(year), value: null }, { countryiso3code: 'IND', date: String(year - 1), value: 4.2 }]]; },
    'raw.githubusercontent.com': () => '[Stocks: Shared large companies]\nRELIANCE, TCS\n[Funds: Shared funds]\n120716\n118550 a comment\n',
    'www.feedrapp.info': (url, at) => ({ responseStatus: 200, responseData: { feed: { entries: stories(siteOf(url.searchParams.get('q')), 12, at).map(row => ({ title: row.title, link: row.link, publishedDate: new Date(row.at).toISOString() })) } } }),
    'api.rss2json.com': (url, at) => ({ status: 'ok', items: stories(siteOf(url.searchParams.get('rss_url')), 12, at).map(row => ({ title: row.title + ' (second route)', link: row.link + '-b', pubDate: new Date(row.at).toISOString().slice(0, 19).replace('T', ' ') })) }),
    'api.mfapi.in': (url, at) => {
      const code = url.pathname.split('/').at(-1);
      if (code === 'latest') return Array.from({ length: 1200 }, (_, index) => ({ schemeCode: 200_000 + index, schemeName: `Sample Flexi Cap Fund ${index} - Direct Plan - Growth`, fundHouse: 'Sample Mutual Fund', date: iso(at - DAY).split('-').reverse().join('-'), nav: '10.0' }));
      if (code === 'search') return Object.entries(FUNDS).map(([schemeCode, [schemeName]]) => ({ schemeCode: Number(schemeCode), schemeName }));
      // Any other code is one of the funds that follow an index.
      const [name, isin] = FUNDS[code] ?? [`Sample Index Fund ${code} - Direct Plan - Growth`, null];
      const from = url.searchParams.get('startDate');
      return { meta: { scheme_code: Number(code), scheme_name: name, fund_house: 'Sample House', scheme_category: 'Equity Scheme - Flexi Cap Fund', isin_growth: isin }, data: nav(code, at).filter(([date]) => date >= from).map(([date, value]) => ({ date: date.split('-').reverse().join('-'), nav: value })) };
    },
    'mf.captnemo.in': (url, at) => {
      const isin = url.pathname.split('/').at(-1), code = Object.keys(FUNDS).find(key => FUNDS[key][1] === isin), rows = nav(code, at);
      return { ISIN: isin, name: FUNDS[code][0], nav: Number(rows[0][1]), date: rows[0][0], historical_nav: rows.slice(1).map(([date, value]) => [date, Number(value)]) };
    },
  };
  const own = {
    '/data/market_economy_news.json': at => ({ schemaVersion: 'market-economy-news-v1', checkedAt: new Date(at - 3_600_000).toISOString(), items: [
      { id: '2350002', headline: 'Sample consumer price release', ministry: 'Ministry of Statistics and Programme Implementation', publishedOn: iso(at - DAY), url: 'https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=2350002&lang=1&reg=20' },
      { id: '2350001', headline: 'Sample budget release', ministry: 'Ministry of Finance', publishedOn: iso(at - 2 * DAY), url: 'https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=2350001&lang=1&reg=20' }] }),
    '/newsdata/sections_latest.json': at => ({ sections: { business: stories('www.thehindu.com', 8, at).map(row => ({ title: row.title, url: row.link, publishedAt: row.at, source: 'The Hindu' })) } }),
  };
  const FIRST = ['api.frankfurter.dev', 'api.gold-api.com', 'data-api.binance.vision', 'stats.bis.org', 'api.worldbank.org', 'www.feedrapp.info', 'api.mfapi.in'];
  const boxHeight = url => ({ indices: 160 + 60 * (url.searchParams.get('list') ?? '').split(',').length, market: 692, sectors: 756, commodities: 534, ipo: 613, results: 577, stock: 480, fund: 675 })[url.pathname.split('/').at(-1)] ?? 400;

  state.handle = async route => {
    const url = new URL(route.request().url()), cors = { 'access-control-allow-origin': '*' };
    if (url.origin + '/' === BASE) return own[url.pathname] ? route.fulfill({ json: own[url.pathname](now()) }) : route.continue();
    state.asked.push(url.hostname + url.pathname);
    if (state.boxes === 'gone' && PROVIDERS.includes(url.hostname)) return route.abort('blockedbyclient');
    if (state.boxes === 'cut' && url.hostname === 's.tradingview.com') return route.abort('connectionreset');
    if (route.request().resourceType() === 'document') {
      if (state.boxes === 'held' && url.hostname === 's.tradingview.com') await state.release;
      if (state.boxes === 'blank' && url.hostname === 'www.plenitude.co.in') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
      const speak = url.hostname === 'www.plenitude.co.in' ? `<script>parent.postMessage({source:'plenitude-embed',type:'resize',height:${boxHeight(url)}},'*')</script>` : '';
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>stand-in</title><body>${url.hostname}${speak}` });
    }
    if (!make[url.hostname]) return route.fulfill({ status: 503, headers: cors, body: '' });
    const at = now(), first = FIRST.includes(url.hostname);
    if (first && state.mode === 'blocked') return route.fulfill({ status: 503, headers: cors, body: 'down' });
    if (first && state.mode === 'silent') return undefined;
    if (first && state.mode === 'corrupt') return route.fulfill({ headers: cors, contentType: 'application/json', body: '{"half": ' });
    const reply = make[url.hostname](url, first && state.mode === 'old' ? at - 9 * DAY : first && state.mode === 'future' ? at + 9 * DAY : at);
    return route.fulfill({ headers: cors, ...(typeof reply === 'string' ? { contentType: 'text/csv', body: reply } : { json: reply }) });
  };
  return state;
}

function seed(funds) {
  // A blocked box shows the browser's own error page, which has no storage.
  if (window !== window.top) return;
  const at = '2026-01-05T00:00:00.000Z';
  const set = (key, value) => localStorage.getItem(key) ?? localStorage.setItem(key, JSON.stringify(value));
  const buy = (id, instrumentKey, quantity, price) => ({ id, type: 'BUY', instrumentKey, exchange: instrumentKey.split(':')[0], symbol: instrumentKey.split(':')[1], date: '2025-03-10', sequenceIndex: 0, quantity, price, fee: 0, notes: '', createdAt: at });
  set('newsapp.market-saved-funds.v1', funds);
  set('newsapp.market-watchlist.v2', { schemaVersion: 2, exchange: 'NSE', keys: ['NSE:RELIANCE', 'NSE:INFY'], revision: 2, updatedAt: at });
  set('newsapp.market-equity-notes.v1', { schemaVersion: 1, exchange: 'NSE', notes: { 'NSE:RELIANCE': { text: 'Buy below 900. Target 1,500', updatedAt: at } }, updatedAt: at });
  set('newsapp.market-s.assets.v1', [{ id: 'g', kind: 'gold', karat: 22, quantity: 50, paid: 400_000 }, { id: 'c', kind: 'cash', currency: 'OMR', quantity: 650, paid: 150_000 }]);
  set('newsapp.market-portfolio.v1', { version: 1, revision: 3, lastModified: at, activePortfolioId: 'default', portfolios: [{ id: 'default', name: 'Primary', createdAt: at, updatedAt: at, manualPriceMarks: {}, transactions: [buy('a', 'FUND:122639', 2000, 75), buy('b', 'NSE:RELIANCE', 100, 1100)] }] });
}

/** `real` leaves the offline worker and the computer's clock in place. The stand-in clock hides which files a page has loaded. */
async function open(browser, size, wanted = replies(), real = false) {
  const context = await browser.newContext({ deviceScaleFactor: SHOTS ? 2 : 1, viewport: { width: size.width, height: size.height }, serviceWorkers: real ? 'allow' : 'block', ...(size.phone ? { hasTouch: true, isMobile: true } : {}) });
  await context.addInitScript(seed, OWN_FUNDS);
  await context.route('**/*', wanted.handle);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  // Outside sites are blocked here, so only a missing file of our own counts.
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource|ERR_|net::|asset could not load|\[RSS\]/.test(message.text())) errors.push(message.text().slice(0, 300)); });
  page.on('response', response => { if (response.status() >= 400 && response.url().startsWith(BASE + 'assets/')) errors.push('missing ' + response.url()); });
  wanted.began = Date.now(); wanted.base = real ? wanted.began : START;
  if (!real) await page.clock.install({ time: START });
  return { context, page, errors, state: wanted };
}
const go = (page, search) => page.evaluate(hash => { location.hash = hash; }, '#/market-s' + search);
/** Ready means: opened, nothing being fetched, and still so 20 frames later. */
const settled = page => page.waitForFunction(() => {
  const root = document.querySelector('.ms'), line = root?.querySelector('.ms-bottom p')?.textContent ?? '';
  const ready = root && line && !/Opening|Getting the first/.test(root.textContent) && root.querySelector('.ms-refresh').getAttribute('aria-busy') === 'false';
  const place = location.hash;
  if (!ready || window.readyPlace !== place) { window.readyPlace = place; window.readyTurns = 0; }
  else window.readyTurns += 1;
  return ready && window.readyTurns >= 20;
}, null, { timeout: 30_000, polling: 'raf' });
/** Moves the page's clock and the replies' clock together. */
async function jump(page, state, ms) { state.base += ms; await page.clock.fastForward(ms); }

function look(size) {
  const root = document.querySelector('.ms'), seen = element => element.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? element.offsetParent !== null;
  const all = selector => [...root.querySelectorAll(selector)].filter(seen);
  const own = element => [...element.childNodes].some(node => node.nodeType === 3 && node.textContent.trim());
  const inline = element => element.closest('p, li > small, label, .ms-foot, .ms-source') && !element.closest('.ms-line');
  const box = element => element.getBoundingClientRect();
  return {
    text: root.innerText, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth, screens: document.documentElement.scrollHeight / size.height,
    // As at the computer's default size of 18, whatever size this screen uses.
    sizes: [...new Set(all('*').filter(own).map(element => Math.round(parseFloat(getComputedStyle(element).fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize) * 18)))].sort((a, b) => a - b),
    small: all('a, button, select, input:not([type=checkbox], [type=radio], [type=range])').filter(element => !inline(element) && (box(element).height < 43.5 || box(element).width < 24)).map(element => `${element.textContent.trim().slice(0, 30)} ${Math.round(box(element).width)}x${Math.round(box(element).height)}`),
    files: [...root.querySelectorAll('input[type=file], a[download]')].length,
    controls: all('a, button, summary, [role=button]').map(element => element.textContent.trim()).filter(text => /\b(save|download|csv|export|import|back ?up|restore)\b/i.test(text)),
    frames: root.querySelectorAll('iframe').length,
    firstScreen: [...root.querySelectorAll('.ms-card')].filter(card => box(card).bottom <= size.height).map(card => card.innerText), firstBox: box(root.querySelector('iframe') ?? root).top,
  };
}

async function checkViews(browser, size) {
  const { context, page, errors, state } = await open(browser, size), problems = [];
  await page.goto(BASE + '#/market-s', { waitUntil: 'domcontentloaded' });
  for (const [name, search] of VIEWS) {
    const say = message => problems.push(`${size.name}, ${name}: ${message}`);
    try {
      await go(page, search);
      await settled(page);
      const seen = await page.evaluate(look, size);
      if (BROKEN.test(seen.text)) say('shows ' + seen.text.match(new RegExp('.{0,30}(?:' + BROKEN.source + ').{0,20}'))[0]);
      if (seen.files || seen.controls.length) say('has a file control: ' + seen.controls.join(', '));
      if (seen.sideways > 0) say(`scrolls sideways by ${seen.sideways} px`);
      if (seen.sizes.some(value => !textSizes(size).includes(value))) say('text sizes ' + seen.sizes.join(', '));
      if (size.phone && seen.small.length) say('small tap targets: ' + seen.small.slice(0, 5).join(' | '));
      if (seen.frames > (size.width < 860 ? 3 : 6)) say(`${seen.frames} provider boxes at once`);
      const most = name === 'today' ? 3 : 4;
      if (size.name === 'phone' && seen.screens > most) say(`${seen.screens.toFixed(2)} screens long, limit ${most}`);
      if (name === 'today' && size.name === 'phone') {
        if (seen.firstScreen.length !== 3 || seen.firstScreen.some(text => !/\d/.test(text))) say('first screen lacks its 3 rates, it shows: ' + JSON.stringify(seen.firstScreen));
        if (seen.firstBox > size.height * 0.6) say('the NIFTY box starts below the first screen');
      }
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${size.name}-${name}.png`, fullPage: true }); }
    } catch (error) { say(String(error.message).split('\n')[0]); }
  }
  if (errors.length) problems.push(`${size.name}: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
  const wrong = [...new Set(state.asked)].filter(address => FORBIDDEN.test(address));
  if (wrong.length) problems.push(`${size.name} contacted ${wrong.join(', ')}`);
  await context.close();
  return problems;
}

/** What each number should come from when its first source fails. null: no other source, so the old value stays. */
const NEXT = {
  rates: 'er-api', 'metal:XAU': 'currency-api-pages', 'metal:HG': null, crypto: 'coinbase', policy: null, inflation: null, growth: null,
  'news:mint': 'news-mint-2', 'news:pulse': 'news-pulse-2', 'fund:122639': 'captnemo-nav',
};
const FAULT_VIEWS = ['', '?tab=currency', '?tab=currency&sub=gold', '?tab=currency&sub=economy', '?tab=news', '?tab=funds'];

async function checkFault(browser, mode) {
  const { context, page, errors, state } = await open(browser, SIZES[0]), problems = [];
  const items = () => page.evaluate(() => JSON.parse(localStorage.getItem('newsapp.market-s.cache.v1') ?? '{}').items ?? {});
  const visit = async note => { const texts = {}; for (const search of FAULT_VIEWS) { await go(page, search); await settled(page); await page.waitForTimeout(100); texts[search] = await page.evaluate(() => document.querySelector('.ms-body').innerText); } state.note = note; return texts; };
  await page.goto(BASE + '#/market-s', { waitUntil: 'domcontentloaded' });
  await visit('healthy');
  await page.waitForTimeout(400);
  const before = await items();
  for (const id of Object.keys(NEXT)) if (!before[id]?.value) problems.push(`${mode}: ${id} was missing before the fault`);
  state.mode = mode;
  await go(page, '?tab=portfolio&sub=calculators');
  await jump(page, state, 25 * 3_600_000);
  const texts = await visit(mode);
  await page.waitForTimeout(400);
  const after = await items();
  for (const [id, next] of Object.entries(NEXT)) {
    const row = after[id];
    if (!row?.value) { problems.push(`${mode}: ${id} lost its value`); continue; }
    if (next && row.sourceId !== next) problems.push(`${mode}: ${id} came from ${row.sourceId}, expected ${next}`);
    if (!next && row.okAt !== before[id].okAt && !['old', 'future'].includes(mode)) problems.push(`${mode}: ${id} claims a fresh answer`);
    if (row.asOf > state.now() + DAY) problems.push(`${mode}: ${id} accepted a date in the future`);
    if (row.asOf < before[id].asOf) problems.push(`${mode}: ${id} went back in time`);
  }
  for (const [search, text] of Object.entries(texts)) if (BROKEN.test(text) || !/\d/.test(text)) problems.push(`${mode}: ${search || 'today'} lost its numbers`);
  // Recovery: the first source is used again once it answers.
  state.mode = 'ok';
  await go(page, '?tab=portfolio&sub=calculators');
  await jump(page, state, 25 * 3_600_000);
  await visit('recovered');
  await page.waitForTimeout(400);
  const later = await items();
  for (const id of ['rates', 'metal:XAU', 'crypto', 'fund:122639']) if (Object.values(NEXT).includes(later[id].sourceId)) problems.push(`${mode}: ${id} did not go back to its first source`);
  if (errors.length) problems.push(`${mode}: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
  await context.close();
  return problems;
}

async function checkBoxes(browser) {
  const { context, page, state } = await open(browser, SIZES[0]), problems = [];
  state.boxes = 'blank';
  await page.goto(BASE + '#/market-s', { waitUntil: 'domcontentloaded' });
  const frame = page.locator('.ms-widget iframe').first();
  await frame.waitFor({ state: 'attached' });
  assert.match(await frame.getAttribute('src'), /plenitude/);
  const boxShows = (name, ms) => page.waitForFunction(wanted => document.querySelector('.ms-widget iframe:not([data-waiting])')?.src.includes(wanted), name, { timeout: ms }).then(() => true, () => false);
  if (!await boxShows('tradingview', 6_000)) problems.push('a blank NIFTY box was not replaced within 6 seconds');
  await page.clock.fastForward(12_500);
  await page.getByText('because Plenitude did not answer').first().waitFor({ timeout: 5_000 }).catch(() => problems.push('the box does not say why it changed its source'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.ms-widget').first().waitFor();
  if (!await boxShows('tradingview', 2_500)) problems.push('the next visit waited again for the source that stays blank');
  state.boxes = 'ok';
  await page.reload({ waitUntil: 'domcontentloaded' });
  if (!await boxShows('plenitude', 6_000)) problems.push('the first source did not come back once it answered');
  // World prices from a slow provider: nothing else takes the place, and the figures show when they come.
  let letGo;
  state.release = new Promise(done => { letGo = done; });
  state.boxes = 'held';
  await go(page, '?tab=indices&sub=world');
  await page.locator('.ms-widget iframe').first().waitFor({ state: 'attached' });
  // On a busy machine the page can start its timer after the first step.
  let said = false;
  for (let step = 0; step < 3 && !said; step += 1) {
    await page.clock.fastForward(20_000);
    said = await page.getByText('Still loading from TradingView').first().waitFor({ timeout: 2_000 }).then(() => true, () => false);
  }
  if (!said) problems.push('a slow World box does not say that it is still loading');
  if (await page.getByRole('heading', { name: 'Commodities' }).count()) problems.push('Commodities took the place of World prices while those were still loading');
  letGo();
  if (!await boxShows('tradingview', 5_000)) problems.push('World prices did not show when they came late');
  // The line fails while the box opens: it opens again by itself, without a page reload.
  state.boxes = 'cut';
  const world = page.locator('.ms-widget[aria-label="World prices"]');
  await go(page, '?tab=indices');
  // A busy machine that is sent straight back never leaves the view, and its box from before stays.
  await world.waitFor({ state: 'detached' });
  await go(page, '?tab=indices&sub=world');
  await world.locator('iframe').waitFor({ state: 'attached' });
  await page.waitForTimeout(700);
  if (await world.locator('iframe:not([data-waiting])').count()) problems.push('a World box that never reached its provider is shown as if it had loaded: ' + (await world.innerText()).replace(/\s+/g, ' '));
  state.boxes = 'ok';
  let came = false;
  for (let step = 0; step < 4 && !came; step += 1) {
    await page.clock.fastForward(5_000);
    came = await world.locator('iframe:not([data-waiting])').first().waitFor({ state: 'attached', timeout: 2_000 }).then(() => true, () => false);
  }
  if (!came) problems.push('World prices stayed away after the line came back');
  // One Refresh button: always in view, for the open view only.
  await go(page, '?tab=indices');
  await settled(page);
  const button = page.getByRole('button', { name: 'Refresh Indices, India' });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  const at = await button.boundingBox();
  if (await page.evaluate(() => window.scrollY) < 200) problems.push('the page is too short to test the Refresh button');
  if (!at || at.y < 0 || at.y > 20) problems.push(`Refresh is out of view after scrolling: ${JSON.stringify(at)}`);
  await jump(page, state, 20_000);
  state.asked.length = 0;
  await button.click();
  if (await button.getAttribute('aria-busy') !== 'true') problems.push('Refresh gives no sign that it works');
  await settled(page);
  if (!state.asked.some(address => /plenitude.*indices/.test(address))) problems.push('Refresh did not load the box again');
  const others = state.asked.filter(address => /mfapi|feedrapp|binance/.test(address));
  if (others.length) problems.push('Refresh fetched other views: ' + others.join(', '));
  // The reader can switch every box off, and no provider is contacted then.
  await go(page, '?status=1');
  await page.getByLabel('Provider widgets').uncheck();
  await page.waitForTimeout(200);
  if (await page.locator('.ms iframe').count()) problems.push('boxes stayed after they were switched off');
  await context.close();
  // On a desktop the app's own menu bar covers the first 55 px.
  const wide = await open(browser, { width: 1440, height: 600 });
  await wide.page.goto(BASE + '#/market-s?tab=indices', { waitUntil: 'domcontentloaded' });
  await settled(wide.page);
  await wide.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await wide.page.waitForTimeout(300);
  const there = await wide.page.locator('.ms-refresh').boundingBox();
  if (await wide.page.evaluate(() => window.scrollY) < 150 || there.y < 54 || there.y > 75) problems.push(`Refresh is out of view on a desktop after scrolling: ${JSON.stringify(there)}`);
  await wide.context.close();
  return problems;
}

/** Each provider's boxes stopped, then the line itself. Our own figures stay on screen, and everything comes back. */
async function checkGone(browser, size) {
  const { context, page, errors, state } = await open(browser, size), problems = [], say = message => problems.push(`${size.name}, all boxes gone: ${message}`);
  const words = () => page.locator('.ms').innerText(), shot = async name => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(100); await page.screenshot({ path: `${SHOTS}/gone-${size.name}-${name}.png`, fullPage: true }); } };
  /** Moves the clock on in steps, as a waiting reader would, until the page says it. */
  const until = async (what, pattern, step = 5_000) => { for (let turn = 0; turn < 30; turn += 1) { if (pattern.test(await words())) return true; await jump(page, state, step); await page.waitForTimeout(80); } say(`${what}, it shows: ${(await words()).replace(/\s+/g, ' ').slice(0, 260)}`); return false; };
  state.boxes = 'blank';
  await page.goto(BASE + '#/market-s?tab=indices', { waitUntil: 'domcontentloaded' });
  await until('NIFTY did not come from an index fund when Plenitude is silent', /from index funds[\s\S]*NIFTY 50[\s\S]*[+−]\d\.\d\d%/);
  await until('it does not say that Plenitude is missing', /Plenitude does not answer\. Each box says/); await shot('one-provider');
  state.boxes = 'gone'; await page.reload({ waitUntil: 'domcontentloaded' });
  await until('the boxes do not say that nobody answered', /Plenitude and TradingView did not answer/);
  await until('the line above does not name both', /(Plenitude and TradingView|TradingView and Plenitude) do not answer\. An ad blocker/);
  await until('SENSEX did not come from an index fund', /SENSEX[\s\S]*from index funds[\s\S]*SENSEX[\s\S]*[+−]\d\.\d\d%/);
  const seen = await page.evaluate(look, size); if (seen.sideways > 0) say('scrolls sideways'); if (seen.sizes.some(value => !textSizes(size).includes(value))) say('text sizes ' + seen.sizes.join(', ')); if (size.phone && seen.small.length) say('small tap targets: ' + seen.small.slice(0, 5).join(' | ')); if (BROKEN.test(seen.text)) say('broken words'); if (seen.controls.length) say('a file control: ' + seen.controls.join(', '));
  await shot('all-providers');
  for (const [name, search, own] of [['today', '', /USD\/INR\s+\d[\s\S]*from index funds/], ['sectors', '?tab=indices&sub=sectors', /NIFTY Financials/], ['world', '?tab=indices&sub=world', /Google Finance[\s\S]*Headlines/], ['research', '?tab=stocks&sub=research&key=RELIANCE', /did not answer/], ['calendar', '?tab=news&sub=calendar', /Crypto and economy/]]) { await go(page, search); await until(name + ' says nothing of its own', own); }
  await go(page, '?status=1'); if (!/Index fund|Instead:/i.test(await page.locator('.ms-status').innerText())) say('Status does not name the stand-ins'); await shot('status');
  state.boxes = 'ok'; await go(page, '?tab=indices'); await jump(page, state, 20_000); await page.getByRole('button', { name: 'Refresh Indices, India' }).click();
  await until('the boxes did not come back', /^(?![\s\S]*(?:do not|does not) answer)[\s\S]*From Plenitude/, 2_000); if (/from index funds/.test(await words())) say('the index funds stayed after the box came back');
  // The line drops: figures stay with their time, and nothing claims to be loading for ever.
  await go(page, ''); await settled(page); await context.setOffline(true); await until('it does not say that it is offline', /You are offline\. The figures here are from \d\d:\d\d or before/);
  if (!/USD\/INR\s+\d/.test(await words())) say('the rates went away offline'); await shot('offline');
  // The other tabs were fetched ahead, so they open at once. Nothing says it is getting what can't come.
  for (const tab of ['Stocks', 'Funds', 'Currency', 'News', 'Portfolio', 'Indices']) {
    await page.locator('.ms-tabs a', { hasText: tab }).click(); const text = await words();
    if (/encountered an error|opens by itself|Opening /.test(text)) say(`${tab} does not open offline: ${text.replace(/\s+/g, ' ').slice(0, 260)}`);
    if (/Getting |sources OK/.test(text)) say(`${tab} claims to be asking while offline: ${text.match(/[^\n]*(?:Getting |sources OK)[^\n]*/)[0]}`);
  }
  await context.setOffline(false); await until('the offline line stayed', /^(?![\s\S]*You are offline)/);
  await context.close();
  // The line drops before the other tabs were fetched: the tab waits, and opens by itself. On the desktop the file only comes
  // once the page is loaded again: older browsers remember a failure, and there the page has to do that by itself.
  const remembers = !size.phone, early = await open(browser, size), text = () => early.page.locator('.ms').innerText(); let cut = true, pages = 0;
  await early.context.route(/\/assets\/Funds-/, route => (cut ? route.abort() : route.fallback()));
  await early.page.goto(BASE + '#/market-s', { waitUntil: 'domcontentloaded' }); await settled(early.page); await early.context.setOffline(true);
  early.page.on('request', request => { if (request.isNavigationRequest() && request.url().startsWith(BASE)) { pages += 1; cut = false; } });
  await early.page.locator('.ms-tabs a', { hasText: 'Funds' }).click(); await early.page.waitForTimeout(300); await jump(early.page, early.state, 5_000);
  if (!/Funds opens by itself once you are online again\./.test(await text())) say('a tab that could not be fetched shows: ' + (await text()).replace(/\s+/g, ' ').slice(0, 260)); if (SHOTS) await early.page.screenshot({ path: `${SHOTS}/gone-${size.name}-tab-waits.png` });
  cut = remembers; await early.context.setOffline(false);
  // The clock can't be moved in the moment in which the page is loaded again.
  for (let turn = 0; turn < 30 && !/My funds[\s\S]*(Find a fund|NAV)/.test(await text()); turn += 1) { await jump(early.page, early.state, 1_000).catch(() => {}); await early.page.waitForTimeout(150); }
  if (pages > 1 || (remembers && !pages)) say(`the page was loaded again ${pages} times`);
  if (/opens by itself|encountered an error|Opening /.test(await text())) say('the tab did not open once the line was back: ' + (await text()).replace(/\s+/g, ' ').slice(0, 260));
  errors.push(...early.errors); await early.context.close();
  if (errors.length) say([...new Set(errors)].slice(0, 3).join(' | '));
  return problems;
}

/** The main files of the first visit load before the worker is there, so the page hands them to it afterwards. */
async function checkReopen(browser) {
  const { context, page, errors } = await open(browser, SIZES[0], replies(), true), problems = [], say = message => problems.push('opened again offline: ' + message);
  await page.goto(BASE + '#/market-s', { waitUntil: 'domcontentloaded' }); await settled(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15_000 });
  const missing = () => page.evaluate(async () => {
    const names = (await caches.keys()).filter(name => /program/.test(name)), kept = new Set(); for (const name of names) for (const request of await (await caches.open(name)).keys()) kept.add(request.url);
    const loaded = performance.getEntriesByType('resource').map(entry => entry.name).filter(name => /\/assets\/[^/]+\.(?:js|css|woff2?)$/.test(name));
    // Portfolio is the last tab to be fetched ahead.
    return loaded.some(name => /\/Portfolio-/.test(name)) ? loaded.filter(name => !kept.has(name)) : ['the file of Portfolio'];
  });
  let left = ['nothing looked at']; for (let turn = 0; turn < 60 && left.length; turn += 1) { await page.waitForTimeout(250); left = await missing(); }
  if (left.length) say(`${left.length} files were not kept, such as ${left[0]}`);
  await page.close(); await context.setOffline(true);
  const again = await context.newPage(), words = () => again.locator('body').innerText(); again.on('pageerror', error => errors.push(String(error)));
  await again.goto(BASE + '#/market-s', { waitUntil: 'domcontentloaded' });
  for (let turn = 0; turn < 60 && !/You are offline/.test(await words()); turn += 1) await again.waitForTimeout(100);
  if (!/You are offline\. The figures here are from \d\d:\d\d or before[\s\S]*USD\/INR\s+\d/.test(await words())) say('it shows ' + (await words()).replace(/\s+/g, ' ').slice(0, 260));
  else for (const [tab, own] of [['Stocks', /My list/], ['Funds', /My funds/], ['Currency', /Convert/], ['News', /Headlines/], ['Portfolio', /Holdings/], ['Indices', /Sectors/]]) {
    await again.locator('.ms-tabs a', { hasText: tab }).click();
    for (let turn = 0; turn < 30 && !own.test(await again.locator('.ms-body').innerText()); turn += 1) await again.waitForTimeout(50);
    const text = await words(); if (!own.test(text) || /encountered an error|opens by itself/.test(text)) say(`${tab} shows ${text.replace(/\s+/g, ' ').slice(0, 260)}`);
  }
  if (errors.length) say([...new Set(errors)].slice(0, 3).join(' | '));
  await context.close();
  return problems;
}

async function checkLinks(browser) {
  const { context, page, errors } = await open(browser, SIZES[3]), problems = [];
  const move = hash => page.evaluate(value => { location.hash = value; }, hash);
  await page.goto(BASE + '#/more', { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'More', exact: true }).waitFor();
  for (const old of OLD_ADDRESSES) for (const [search, target] of OLD_LINKS) {
    await move(old + search);
    try {
      await page.waitForFunction(value => location.hash === value, '#' + target, { timeout: 10_000 });
      if (target.startsWith('/settings')) await page.getByRole('heading', { name: 'Market records' }).waitFor({ timeout: 10_000 });
      else await settled(page);
      if (await page.evaluate(() => location.hash) !== '#' + target) throw new Error('moved on');
    } catch { problems.push(`${old}${search} landed on ${await page.evaluate(() => location.hash)}, expected #${target}`); }
  }
  // Back must leave the old address behind, not return to it.
  await move('#/more');
  await page.getByRole('heading', { name: 'More', exact: true }).waitFor();
  await move('#/markets?view=funds');
  await settled(page);
  await page.goBack();
  await page.getByRole('heading', { name: 'More', exact: true }).waitFor({ timeout: 10_000 }).catch(() => problems.push('Back from a redirected link did not leave Market_S'));
  if (errors.length) problems.push(`links: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
  await context.close();
  return problems;
}

/** A shared list is named first, then added to the reader's own, which stay in front. */
async function checkShared(browser) {
  const { context, page, errors } = await open(browser, SIZES[0]), problems = [], kept = key => page.evaluate(name => JSON.parse(localStorage.getItem(name)), key);
  const wait = async (what, work) => { for (let turn = 0; turn < 60; turn += 1) { if (await work()) return; await new Promise(done => setTimeout(done, 100)); } problems.push('shared lists: ' + what); };
  await page.goto(BASE + '#/market-s?tab=stocks', { waitUntil: 'domcontentloaded' }); await settled(page);
  if (!/Shared large companies\s+Reliance Industries, Tata Consultancy Services/.test(await page.locator('.ms').innerText())) problems.push('shared lists: the stocks are not named');
  await page.getByRole('button', { name: 'Add 1 to mine' }).click();
  await wait('the stock was not added', async () => String((await kept('newsapp.market-watchlist.v2')).keys) === 'NSE:RELIANCE,NSE:INFY,NSE:TCS');
  await go(page, '?tab=funds'); await settled(page); await page.getByRole('button', { name: 'Add 1 to mine' }).click();
  await wait('the fund was not added', async () => { const codes = await kept('newsapp.market-saved-funds.v1'); return codes.join() === [...OWN_FUNDS, '118550'].join(); });
  if (errors.length) problems.push('shared lists: ' + errors[0]);
  await context.close();
  return problems;
}

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort', '--base', '/'], { stdio: 'ignore' });
let browser;
try {
  for (let tries = 0; ; tries += 1) {
    try { if ((await fetch(BASE, { signal: AbortSignal.timeout(1000) })).ok) break; } catch { /* not up yet */ }
    if (tries === 60) throw new Error('The preview server did not start. Run npm run build first.');
    await new Promise(done => setTimeout(done, 250));
  }
  browser = await chromium.launch(process.env.MARKET_BROWSER_EXECUTABLE ? { executablePath: process.env.MARKET_BROWSER_EXECUTABLE } : {});
  const jobs = [];
  if (!ONLY || ONLY === 'views') jobs.push(...SIZES.map(size => () => checkViews(browser, size)));
  if (!ONLY || ONLY === 'faults') jobs.push(...['blocked', 'silent', 'corrupt', 'old', 'future'].map(mode => () => checkFault(browser, mode)));
  if (!ONLY || ONLY === 'boxes') jobs.push(() => checkBoxes(browser));
  if (!ONLY || ONLY === 'gone') jobs.push(...[SIZES[0], SIZES[3]].map(size => () => checkGone(browser, size)), () => checkReopen(browser));
  if (!ONLY || ONLY === 'shared') jobs.push(() => checkShared(browser));
  if (!ONLY || ONLY === 'links') jobs.push(() => checkLinks(browser));
  // Four windows at a time.
  const problems = [], queue = [...jobs];
  const run = async job => { try { return await job(); } catch (error) { return [String(error.message).slice(0, 400)]; } };
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) problems.push(...await run(queue.shift())); }));
  for (const problem of problems) console.error('FAIL ' + problem);
  assert.equal(problems.length, 0, `${problems.length} problems`);
  console.log(`Market_S browser check passed: ${VIEWS.length} views at ${SIZES.length} sizes, 5 kinds of source failure, provider boxes, all providers gone, offline, opened again offline, shared lists, ${OLD_LINKS.length * OLD_ADDRESSES.length} old links.`);
} finally {
  await browser?.close();
  server.kill();
}
