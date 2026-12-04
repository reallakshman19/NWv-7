import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
const real=process.argv.includes('--real-snapshots');
const base='http://127.0.0.1:4193';
const snapshots=real?await Promise.all(['muscat','chennai'].map(async city=>JSON.parse(await fs.readFile(path.join('public','data','civic',city+'.json'),'utf8')))):[];
const now=real?Math.max(...snapshots.map(s=>s.fetchedAt))+1000:Date.now();
const original=snapshots.map(s=>{const available=s.items.filter(r=>r.kind!=='weather'&&r.expiresAt>now);return available.find(r=>r.impactWindows.some(w=>w.precision==='time'))||available[0];});
if(real)assert.ok(original.every(Boolean),'Both published city snapshots must have a usable civic item at collection time');
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser working directory must be D:');
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js',...(real?['preview']:[]),'--host','127.0.0.1','--port','4193','--strictPort','--base','/'],{stdio:'inherit'});
let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(base)).ok)break;}catch{}if(i===79)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport});
  const rows=city=>({schemaVersion:1,cityId:city.toLowerCase(),city,fetchedAt:now,items:[{id:'civic-smoke-'+city,cityId:city.toLowerCase(),city,kind:'road',title:city+' civic browser fixture',description:'Local notice',url:'https://example.org/notice',source:'Test notice',expiresAt:now+86400000,impactWindows:[{startAt:now+3600000,endAt:now+7200000,precision:'time',areas:[city]}]}]});
  if(!real)await context.route('**/data/civic/*.json',route=>route.fulfill({json:rows(route.request().url().includes('muscat')?'Muscat':'Chennai')}));
  const page=await context.newPage();
  if(real)await page.clock.setFixedTime(new Date(now));
  const [muscatTitle,chennaiTitle]=real?original.map(r=>r.title):['Muscat civic browser fixture','Chennai civic browser fixture'];
  await page.goto(base+'/#/up-ahead',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:/Civics/}).click({timeout:90000});
  await page.getByText(muscatTitle,{exact:true}).waitFor({timeout:30000});
  await page.getByText(chennaiTitle,{exact:true}).waitFor({timeout:30000});
  await page.getByRole('button',{name:'Refresh notices'}).click();
  await page.getByText(muscatTitle,{exact:true}).waitFor();
  await page.getByRole('button',{name:/Alerts/}).click();
  await page.getByText(muscatTitle,{exact:true}).waitFor();
  const byTitle=title=>page.locator('.civic-v2-card').filter({has:page.getByRole('heading',{name:title,exact:true})});
  const card=byTitle(muscatTitle);
  if(real)for(const [index,title] of [muscatTitle,chennaiTitle].entries()){
   const notice=byTitle(title);
   await notice.waitFor();
   assert.equal(await notice.locator('.civic-v2-windows > div').count(),original[index].impactWindows.length);
   assert.equal(await notice.getByRole('link',{name:'Details ↗',exact:true}).getAttribute('href'),original[index].url);
  }
  await card.getByRole('button',{name:'+ Plan'}).click();
  await card.getByRole('button',{name:'Saved'}).waitFor();
  await page.getByRole('button',{name:/Offers/}).click();
  assert.equal(await page.locator('.civic-v2-panel').count(),0);
  await page.getByRole('button',{name:/Civics/}).click();
  await page.getByText(muscatTitle,{exact:true}).waitFor();
  await page.getByRole('button',{name:/Refresh notices|Refreshing/}).waitFor();
  await page.reload({waitUntil:'domcontentloaded'});
  const saved=await page.evaluate(title=>Object.values(JSON.parse(localStorage.getItem('upAhead_planner')||'{}'))
   .flat().filter(item=>item.title===title).map(item=>({eventDateKey:item.eventDateKey,eventStartAt:item.eventStartAt,eventEndAt:item.eventEndAt})),muscatTitle);
  assert.equal(saved.length,1,'Existing Planner storage should retain one saved occurrence after reload');
  if(real&&original[0].impactWindows.length>1)assert.ok(!saved[0].eventStartAt&&!saved[0].eventEndAt,'Multi-window notice must not be saved as one continuous closure');
  console.log('Civic browser route passed',real?'compiled app + actual snapshots':'controlled cache fixtures',viewport);
  await context.close();
 }
}finally{await browser?.close();server.kill();}
