// Temporary: page structure of Oman Air's news page. Removed before review.
import { JSDOM, VirtualConsole } from 'jsdom';
const UA = 'NewsWeather-RetailOffers/1.0 (public offer preview)';
const get = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': UA, Accept: 'text/html, application/xhtml+xml' } }); const t = await r.text(); console.log(`GET ${r.status} ${t.length} ${r.headers.get('content-type')} ${r.url}`); return t; };
await get('https://www.malaysiaairlines.com/in/en/promotions.model.json');
const list = new JSDOM(await get('https://services.omanair.com/om/en/PressRelease'), { url: 'https://services.omanair.com/om/en/PressRelease', virtualConsole: new VirtualConsole() }).window.document;
const links = [...list.querySelectorAll('a[href*="/PressRelease/"]')]; console.log('LINKS', links.map(a => a.href + ' | ' + a.textContent.replace(/\s+/g, ' ').trim().slice(0, 90)).join('\n'));
let box = links[0]; for (let i = 0; i < 5 && box && !/Date/.test(box.textContent); i++) box = box.parentElement; console.log('BOX', box?.outerHTML.replace(/\s+/g, ' ').slice(0, 2500));
for (const slug of ['oman-airs-global-sale-offers-up-to-20-off-fares-network-wide', 'oman-air-announces-global-sale-with-fares-starting-from-omr-35-plus-savings-on-extra-baggage-and-preferred-seating', 'oman-air-launches-3-day-flash-sale-with-fares-starting-from-omr-79']) {
  const d = new JSDOM(await get('https://services.omanair.com/PressRelease/' + slug), { virtualConsole: new VirtualConsole() }).window.document;
  const p = [...d.querySelectorAll('p,div')].filter(x => /travel between/.test(x.textContent)).pop(); let b = p; for (let i = 0; i < 6 && b && !/Date\s*:/.test(b.textContent); i++) b = b.parentElement;
  console.log('RELEASE', slug, '\n', b?.outerHTML.replace(/\s+/g, ' ').replace(/ style="[^"]*"/g, '').slice(0, 4500));
}
