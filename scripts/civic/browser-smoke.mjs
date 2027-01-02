import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
const real=process.argv.includes('--real-snapshots');
const compiled=real||process.argv.includes('--compiled');
const base='http://127.0.0.1:4193';
const snapshots=real?await Promise.all(['muscat','chennai'].map(async city=>JSON.parse(await fs.readFile(path.join('scripts','civic','fixtures',city+'-20261205.json'),'utf8')))):[];
const now=real?Math.max(...snapshots.map(s=>s.fetchedAt))+1000:Date.now();
const original=snapshots.map(s=>{const available=s.items.filter(r=>r.kind!=='weather'&&r.expiresAt>now);return available.find(r=>r.impactWindows.some(w=>w.precision==='time'))||available[0];});
if(real)assert.ok(original.every(Boolean),'Both published city snapshots must have a usable civic item at collection time');
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser working directory must be D:');
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js',...(compiled?['preview']:[]),'--host','127.0.0.1','--port','4193','--strictPort','--base','/'],{stdio:'inherit'});
let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(base)).ok)break;}catch{}if(i===79)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true,...(process.env.CIVIC_CHROMIUM_PATH?{executablePath:process.env.CIVIC_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}:{})});
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport});
  const sourceStatus={transport:{name:'Transport desk',state:'available',refreshMinutes:60,checkedAt:now,lastSuccessAt:now}};
  let mode='normal';
  const rows=city=>{
   const revised=mode==='revised'&&city==='Muscat',cancelled=['cancelled','archive'].includes(mode)&&city==='Muscat';
   const item={id:'civic-smoke-'+city,cityId:city.toLowerCase(),city,kind:'road',title:city+' civic browser fixture',description:'Local notice',url:'https://example.org/notice',source:'Test notice',expiresAt:now+86400000,impactWindows:[{startAt:now+3600000,endAt:now+7200000,precision:'time',areas:[city]}]};
   if(revised)Object.assign(item,{updatedAt:now,updateKind:'revised',impactWindows:[{startAt:now+3*3600000,endAt:now+4*3600000,precision:'time',areas:['Qurum'],segment:'Revised route to Qurum'}]});
   if(cancelled)Object.assign(item,{status:'resolved',updatedAt:now,updateKind:'resolved',title:'Muscat civic browser fixture cancelled',impactWindows:[]});
   return {schemaVersion:1,cityId:city.toLowerCase(),city,fetchedAt:now,items:['empty','archive'].includes(mode)?[]:[item],...(mode==='archive'&&cancelled?{plannerUpdates:[item]}:{}),sourceStatus:mode==='empty'?{transport:{...sourceStatus.transport,state:'empty'}}:sourceStatus};
  };
  await context.route('**/data/civic/*.json',route=>{
   const city=route.request().url().includes('muscat')?'Muscat':'Chennai';
   if(real)return route.fulfill({json:snapshots.find(r=>r.city===city)});
   if(mode==='outage'&&city==='Chennai')return route.fulfill({status:503});
   return route.fulfill({json:rows(city)});
  });
  // The published feed's own warnings come first in Alerts. On a rainy day they fill the first page,
  // and the fixture would wait under "Show more". So this test leaves them out.
  await context.route(/\/up_ahead\.json(\?|$)/,async route=>{
   const response=await route.fetch().catch(()=>null);
   if(!response?.ok())return route.continue();
   const feed=await response.json();
   return route.fulfill({response,json:{...feed,items:(feed.items||[]).filter(item=>!['weather_alerts','alerts'].includes(item.category))}});
  });
  const page=await context.newPage();
  if(real)await page.clock.setFixedTime(new Date(now));
  const [muscatTitle,chennaiTitle]=real?original.map(r=>r.title):['Muscat civic browser fixture','Chennai civic browser fixture'];
  await page.goto(base+'/#/up-ahead',{waitUntil:'domcontentloaded'});
  try{await page.getByRole('button',{name:/Civics/}).click({timeout:90000});}
  catch(error){console.error('Civic navigation unavailable',viewport, (await page.locator('body').innerText()).slice(0,2000));throw error;}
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
  if(!real){
   await page.getByRole('button',{name:/Alerts/}).click();
   await page.getByText('Muscat: Sources checked',{exact:true}).waitFor();
   mode='outage';
   await page.getByRole('button',{name:'Refresh notices'}).click();
   await page.getByText('Chennai: Source freshness not confirmed',{exact:true}).waitFor();
   await byTitle(chennaiTitle).waitFor();
   await page.getByText('Muscat: Sources checked',{exact:true}).waitFor();
   mode='revised';
   await page.getByRole('button',{name:'Refresh notices'}).click();
   await page.getByText('Revised route to Qurum',{exact:true}).waitFor();
   assert.equal(await byTitle(muscatTitle).count(),1);
   assert.equal(await card.locator('.civic-v2-windows > div').count(),1);
   mode='cancelled';
   await page.getByRole('button',{name:'Refresh notices'}).click();
   const closed=byTitle('Muscat civic browser fixture cancelled');
   await closed.getByText('Cancelled',{exact:true}).waitFor();
   assert.equal(await closed.locator('.civic-v2-windows > div').count(),0);
   assert.equal(await closed.getByRole('button',{name:'+ Plan'}).count(),0);
   const savedAfter=await page.evaluate(title=>Object.values(JSON.parse(localStorage.getItem('upAhead_planner')||'{}')).flat().filter(item=>item.title===title).length,muscatTitle);
   assert.equal(savedAfter,1,'Civic revisions must not rewrite saved Planner entries');
   mode='empty';
   await page.getByRole('button',{name:'Refresh notices'}).click();
   await page.getByText('Muscat: Sources checked',{exact:true}).waitFor();
   await page.getByText('Chennai: Sources checked',{exact:true}).waitFor();
   await page.getByText('Muscat: Sources checked',{exact:true}).click();
   await page.locator('details').filter({has:page.getByText('Muscat: Sources checked',{exact:true})}).getByText(/Transport desk: Checked · returned no reports/).waitFor();
   // Simulate reopening Planner after the cancellation aged out of active
   // Civic cards. Use only the public, bounded amendment archive.
   mode='archive';
   const originalPlanBytes=await page.evaluate(()=>localStorage.getItem('upAhead_planner'));
   await page.goto(base+'/#/my-planner',{waitUntil:'domcontentloaded'});
   await page.reload({waitUntil:'domcontentloaded'});
   await page.getByText('Notice cancelled or lifted',{exact:true}).waitFor({timeout:40000});
   await page.getByRole('button',{name:'Inspect '+muscatTitle,exact:true}).click();
   const inspector=page.getByRole('dialog',{name:'Planner item inspector'});
   await inspector.getByText('Your saved date, notes and reminders have not changed.',{exact:true}).waitFor();
   await inspector.getByRole('link',{name:/Open notice update/}).waitFor();
   await inspector.getByRole('button',{name:'Export saved calendar entry'}).waitFor();
   assert.equal(await page.evaluate(()=>localStorage.getItem('upAhead_planner')),originalPlanBytes);
  }
  console.log('Civic browser route passed',real?'compiled app + frozen actual snapshots':'city failover, checked-empty, revision, cancellation and unchanged saved Planner entries',viewport);
  await context.close();
 }
}finally{await browser?.close();server.kill();}
