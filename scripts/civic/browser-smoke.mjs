import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import path from 'node:path';
const base='http://127.0.0.1:4193', now=Date.now();
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser working directory must be D:');
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4193','--strictPort','--base','/'],{stdio:'inherit'});
let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(base)).ok)break;}catch{}if(i===79)throw Error('Vite not ready');await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport});
  const rows=city=>({schemaVersion:1,cityId:city.toLowerCase(),city,fetchedAt:now,items:[{id:'civic-smoke-'+city,cityId:city.toLowerCase(),city,kind:'road',title:city+' civic browser fixture',description:'Local notice',url:'https://example.org/notice',source:'Test notice',expiresAt:now+86400000,impactWindows:[{startAt:now+3600000,endAt:now+7200000,precision:'time',areas:[city]}]}]});
  await context.route('**/data/civic/*.json',route=>route.fulfill({json:rows(route.request().url().includes('muscat')?'Muscat':'Chennai')}));
  const page=await context.newPage();
  await page.goto(base+'/#/up-ahead',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:/Civics/}).click({timeout:90000});
  await page.getByText('Muscat civic browser fixture',{exact:true}).waitFor({timeout:30000});
  await page.getByText('Chennai civic browser fixture',{exact:true}).waitFor({timeout:30000});
  await page.getByRole('button',{name:'Refresh notices'}).click();
  await page.getByText('Muscat civic browser fixture',{exact:true}).waitFor();
  await page.getByRole('button',{name:/Alerts/}).click();
  await page.getByText('Muscat civic browser fixture',{exact:true}).waitFor();
  const card=page.locator('.civic-v2-card').filter({hasText:'Muscat civic browser fixture'});
  await card.getByRole('button',{name:'+ Plan'}).click();
  await card.getByRole('button',{name:'Saved'}).waitFor();
  await page.getByRole('button',{name:/Offers/}).click();
  assert.equal(await page.locator('.civic-v2-panel').count(),0);
  await page.getByRole('button',{name:/Civics/}).click();
  await page.getByText('Muscat civic browser fixture',{exact:true}).waitFor();
  await page.getByRole('button',{name:/Refresh notices|Refreshing/}).waitFor();
  console.log('Civic browser route passed',viewport);
  await context.close();
 }
}finally{await browser?.close();server.kill();}
