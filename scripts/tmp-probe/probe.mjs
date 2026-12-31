// Temporary: reads the three usable official pages once. Removed before review.
import { chromium } from 'playwright';
const UA = 'NewsWeather-RetailOffers/1.0 (public offer preview)';
const json = async url => { try { const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': UA, Accept: 'application/json' } }); const t = await r.text(); console.log(`JSON ${r.status} ${t.length} ${url}`); return t; } catch (e) { console.log('JSON', e.name, url); return ''; } };
const offers = await json('https://www.airindiaexpress.com/bin/fetchoffers?offerIds=OFFER149,OFFER142,OFFER80,OFFER148,OFFER152,OFFER141,OFFER139,OFFER163,OFFER138');
console.log(offers.slice(0, 9000));
const deals = await json('https://www.airindiaexpress.com/deals.model.json');
console.log([...deals.matchAll(/.{120}OFFER\d+.{120}/g)].slice(0, 6).map(m => m[0]).join('\n~~\n'));
const mh = await json('https://www.malaysiaairlines.com/in/en/promotions.model.json');
console.log([...mh.matchAll(/.{500}Book by.{900}/gs)].slice(0, 3).map(m => m[0]).join('\n~~\n'));
const browser = await chromium.launch();
const open = async (url, wait = 6000) => { const page = await (await browser.newContext()).newPage(); await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }); await page.waitForTimeout(wait); return page; };
const clip = (t, n) => t.split('\n').map(x => x.trim()).filter(Boolean).join('\n').slice(0, n);
await Promise.all([
  (async () => { const p = await open('https://www.airindiaexpress.com/terms-and-conditions'); const t = clip(await p.locator('body').innerText(), 200000); const lines = t.split('\n');
    console.log('AIXTERMS\n' + lines.filter(x => /robot|spider|scrap|crawl|automat|reproduc|republish|non-commercial|copyright|intellectual|hyperlink|data mining/i.test(x)).map(x => x.slice(0, 2500)).join('\n--\n')); })(),
  (async () => { const p = await open('https://www.malaysiaairlines.com/in/en/promotions.html'); console.log('MHPAGE\n' + clip(await p.locator('body').innerText(), 6000));
    const links = await p.locator('a').evaluateAll(all => [...new Set(all.filter(a => /promotions\/|\/cug\//.test(a.href)).map(a => a.href + ' | ' + a.innerText.replace(/\s+/g, ' ')))]); console.log('MHLINKS\n' + links.join('\n'));
    for (const url of [...new Set(links.map(x => x.split(' | ')[0]))].slice(0, 6)) { try { const d = await open(url, 5000); console.log('MHDETAIL ' + url + '\n' + clip(await d.locator('body').innerText(), 5000)); } catch (e) { console.log('MHDETAIL ' + url + ' ' + e.name); } } })(),
  (async () => { const p = await open('https://www.spicejet.com/'); const t = clip(await p.locator('body').innerText(), 60000); const i = t.indexOf('30% Off'); console.log('SPICE\n' + t.slice(Math.max(0, i - 800), i + 1500)); })(),
].map(x => x.catch(e => console.log('ERR', String(e).slice(0, 200)))));
await browser.close();
