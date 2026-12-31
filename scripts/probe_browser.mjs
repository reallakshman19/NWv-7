import { chromium } from 'playwright';
const b = await chromium.launch(); const p = await (await b.newContext()).newPage();
for (const wait of ['commit', 'domcontentloaded']) { const t = Date.now();
  try { const r = await p.goto('https://www.citycentremalls.com/en-om/city-centre-muscat/offers', { timeout: 60000, waitUntil: wait }); console.log('CCM', wait, r.status(), await p.title(), (await p.content()).length, Date.now() - t); }
  catch (e) { console.log('CCM', wait, String(e).slice(0, 200), Date.now() - t); } }
await b.close();
