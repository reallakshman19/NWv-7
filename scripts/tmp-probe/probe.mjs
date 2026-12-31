// Temporary: one polite reading of each official page, to learn which answer GitHub. Removed before review.
import { JSDOM, VirtualConsole } from 'jsdom';
import { chromium } from 'playwright';
const UA = 'NewsWeather-RetailOffers/1.0 (public offer preview)';
const plain = {
  'air-india': 'https://www.airindia.com/in/en/book/exclusive-deals.html', 'aix': 'https://www.airindiaexpress.com/deals',
  indigo: 'https://www.goindigo.in/press-releases.html', 'alliance': 'https://www.allianceair.in/', spicejet: 'https://www.spicejet.com/',
  starair: 'https://starair.in/', fly91: 'https://fly91.in/', indiaone: 'https://www.indiaoneair.com/',
  omanair: 'https://services.omanair.com/om/en/PressRelease', airarabia: 'https://www.airarabia.com/en/plan/reservation/best-offers',
  emirates: 'https://www.emirates.com/om/english/special-offers/', etihad: 'https://www.etihad.com/en-om/offers', flydubai: 'https://www.flydubai.com/en/offers/',
  qatarom: 'https://www.qatarairways.com/en-om/offers.html', qatarin: 'https://www.qatarairways.com/en-in/offers.html', gulfair: 'https://www.gulfair.com/',
  kuwait: 'https://kuwaitairways.com/en/promotions', jazeera: 'https://www.jazeeraairways.com/en', saudia: 'https://www.saudia.com/en/flight-deals',
  flynas: 'https://www.flynas.com/en/flights-international-promo', flyadeal: 'https://www.flyadeal.com/flights/en-in/flights-from-india', riyadh: 'https://www.riyadhair.com/en/offers/global-sale',
  airasia: 'https://www.airasia.com/flights/india/', batik: 'https://www.batikair.com.my/my/promo', ba: 'https://www.britishairways.com/content/en/in/offers',
  cathay: 'https://flights.cathaypacific.com/en_IN.html', ethiopian: 'https://www.ethiopianairlines.com/en-in/flights-from-chennai',
  malaysia: 'https://www.malaysiaairlines.com/in/en/promotions.html', scoot: 'https://www.flyscoot.com/flights/en-in/flights-from-chennai',
  singapore: 'https://www.singaporeair.com/en_UK/in/plan-travel/local-promotions/early-bird-fares/', srilankan: 'https://www.srilankan.com/en-in/',
  thai: 'https://www.thaiairways.com/en-in/content/offers-Promotions/', turkish: 'https://www.turkishairlines.com/en-int/campaigns/',
  egyptair: 'https://www.egyptair.com/en/Plan/special-offers/Pages/default.aspx', pegasus: 'https://www.flypgs.com/en/campaigns',
  hypermax: 'https://www.hypermax.com.om/mafomn/en/shop/storespromotions', sharaf: 'https://oman.sharafdg.com/catalogue-oman/',
};
const rendered = ['aix', 'alliance', 'spicejet', 'emirates', 'etihad', 'flydubai', 'jazeera', 'malaysia', 'thai', 'cathay', 'qatarom', 'riyadh', 'airarabia'];
const get = async (url, accept = 'text/html') => {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': UA, Accept: accept } });
  return { status: response.status, url: response.url, body: (await response.text()).slice(0, 3000000) };
};
function allowed(robots, path) {
  // Longest matching rule of the group for every reader.
  let on = false, best = ['', true], seen = false;
  for (const raw of robots.split(/\r?\n/)) {
    const [, key, value] = raw.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i) || [];
    if (!key) continue;
    if (/^user-agent$/i.test(key)) { on = seen ? value === '*' : on || value === '*'; seen = false; continue; }
    seen = true;
    if (!on || !value || !/^(dis)?allow$/i.test(key)) continue;
    const rule = new RegExp('^' + value.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\\\?/g, '\\?').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (rule.test(path) && value.length >= best[0].length) best = [value, /^allow/i.test(key)];
  }
  return best[1];
}
const text = html => { const dom = new JSDOM(html, { virtualConsole: new VirtualConsole() }); for (const n of dom.window.document.querySelectorAll('script,style,noscript')) n.remove();
  const out = (dom.window.document.body?.innerHTML || '').replace(/<[^>]+>/g, '\n').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean); dom.window.close(); return out; };
const OFFERISH = /\b(until|till|valid|book (by|before|until)|booking period|sale|promo|offer ends|% ?off|\d+%|travel period|20 ?2[67])\b/i;
const show = lines => [...new Set(lines.filter(x => x.length < 400 && OFFERISH.test(x)))].slice(0, 40).forEach(x => console.log('     · ' + x));
const may = {};
for (const [id, url] of Object.entries(plain)) {
  const at = new URL(url);
  let rules = 'none';
  try { const r = await get(at.origin + '/robots.txt', 'text/plain'); rules = r.status; may[id] = r.status === 200 && !/<html/i.test(r.body) ? allowed(r.body, at.pathname + at.search) : r.status < 500 && r.status !== 403; } catch (e) { rules = e.cause?.code || e.name; may[id] = true; }
  if (!may[id]) { console.log(`## ${id} robots=${rules} NOT ALLOWED`); continue; }
  try { const r = await get(url); const lines = text(r.body); console.log(`## ${id} robots=${rules} http=${r.status} bytes=${r.body.length} lines=${lines.length} ${r.url !== url ? '-> ' + r.url : ''}`); if (r.status === 200) show(lines); }
  catch (e) { console.log(`## ${id} robots=${rules} ${e.cause?.code || e.name}`); }
}
const browser = await chromium.launch();
for (const id of rendered.filter(id => may[id])) {
  const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
  const calls = new Set();
  page.on('response', r => { if (/json/.test(r.headers()['content-type'] || '') && /offer|deal|promo/i.test(r.url())) calls.add(`${r.status()} ${r.url().slice(0, 200)}`); });
  try {
    const r = await page.goto(plain[id], { waitUntil: 'domcontentloaded', timeout: 30000 }); await page.waitForTimeout(7000);
    const lines = (await page.locator('body').innerText()).split('\n').map(x => x.trim()).filter(Boolean);
    console.log(`@@ ${id} browser http=${r?.status()} lines=${lines.length} ${page.url()}`); show(lines); calls.forEach(x => console.log('     json ' + x));
    if (id === 'aix') for (const offer of ['OFFER80', 'OFFER142', 'OFFER141']) {
      await page.goto(`https://www.airindiaexpress.com/offer-details?offerid=${offer}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.getByText('Terms & Conditions', { exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {}); await page.waitForTimeout(3000);
      const body = await page.locator('body').innerText(); const from = body.indexOf('Limited Time Offers'); console.log(`   -- ${offer}\n${body.slice(from, from + 2600)}`);
    }
    if (id === 'aix') { await page.goto('https://www.airindiaexpress.com/terms-and-conditions', { waitUntil: 'domcontentloaded', timeout: 30000 }); await page.waitForTimeout(6000);
      const body = await page.locator('body').innerText(); body.split('\n').filter(x => /robot|scrap|automat|reproduc|republish|commercial|copyright|link/i.test(x)).slice(0, 25).forEach(x => console.log('   TERMS ' + x.slice(0, 900))); }
  } catch (e) { console.log(`@@ ${id} browser ${e.name} ${String(e.message).slice(0, 120)}`); }
  await page.context().close();
}
await browser.close();
