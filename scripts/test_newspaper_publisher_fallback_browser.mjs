import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const publicBase=process.env.NEWSPAPER_PUBLIC_URL;
const base=publicBase||'http://127.0.0.1:4197/';
const sections=JSON.parse(await fs.readFile('public/newsdata/sections_latest.json','utf8'));
const clock=Number(sections.fetchedAt)+120000;
assert.ok(Number.isFinite(clock));
const HOUR=3600000;
const routeOneTitle='Primary Hindu edition stays visible';
const missingTitle='Matched Indian Express headline from Sections';
const alternateTitle='Daily Thanthi from alternate publication';
const pageRows=(articles)=>[{page:'Front Page',articles}];
const row=(title,host,slug,publishedAt)=>({
 title,link:'https://'+host+'/'+slug,url:'https://'+host+'/'+slug,publishedAt,publishedAtSource:'feed_published',timestampConfidence:'high',
});
const indian=row(missingTitle,'indianexpress.com','fixture-ie',clock-3*HOUR);
const platform=sections.sections.world?.[0] || Object.values(sections.sections).find(items=>items?.length)?.[0];
const inlet={...sections,fetchedAt:clock-HOUR,sections:{...sections.sections,
 india:[...(sections.sections.india||[]),{...platform,...indian,id:'newspaper-ie-control',source:'Indian Express',sourceGroup:'indian_express',suppressionReason:null}],
}};
const primary={lastUpdated:clock-HOUR,sources:{
 THE_HINDU:pageRows([row(routeOneTitle,'www.thehindu.com','primary-hindu',clock-4*HOUR)]),
 INDIAN_EXPRESS:pageRows([row('Wrong publisher must not be relabeled','www.thehindu.com','foreign',clock-HOUR)]),
}};
const alternate={lastUpdated:clock-2*HOUR,sources:{
 THE_HINDU:pageRows([row('Do not replace the healthy publisher','www.thehindu.com','backup-hindu',clock-2*HOUR)]),
 DAILY_THANTHI:pageRows([row(alternateTitle,'www.dailythanthi.com','backup-thanth',clock-8*HOUR)]),
}};
const server=publicBase?null:spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4197','--strictPort','--base','/'],{stdio:'inherit'});
let browser;
try{
 for(let i=0;i<55;i++){
  try{if((await fetch(base,{signal:AbortSignal.timeout(2000)})).ok)break;}catch{}
  if(i===54)throw Error('Newspaper preview did not start');
  await new Promise(r=>setTimeout(r,500));
 }
 browser=await chromium.launch({headless:true,...(process.env.NEWSPAPER_BROWSER_EXECUTABLE?
  {executablePath:process.env.NEWSPAPER_BROWSER_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}: {})});
 const assets=new Map();
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport,serviceWorkers:'block'});
  let paperCalls=0, release;
  const allowCors={'access-control-allow-origin':'*'};
  const hold=new Promise(resolve=>{release=resolve;});
  await context.route('**/*',async route=>{
   const url=route.request().url();
   if(url.includes('/data/epaper_data.json')){
    if(paperCalls++===0)return route.fulfill({headers:allowCors,json:primary});
    await hold;return route.fulfill({headers:allowCors,json:alternate});
   }
   if(url.includes('/newsdata/sections_latest.json')||url.includes('/preview/sections/latest')){
    return route.fulfill({headers:allowCors,json:inlet});
   }
   if(!url.startsWith(base))return route.fulfill({status:503,headers:allowCors});
   if(!publicBase)return route.continue();
   if(!assets.has(url))assets.set(url,fetch(url,{signal:AbortSignal.timeout(17000)}).then(async r=>({
    status:r.status,contentType:r.headers.get('content-type')||'application/octet-stream',body:Buffer.from(await r.arrayBuffer())
   })).catch(()=>({status:503,body:'Unavailable in verification network'})));
   return route.fulfill(await assets.get(url));
  });
  const page=await context.newPage();
  await page.clock.setFixedTime(new Date(clock));
  const cssErrors=[];page.on('pageerror',e=>cssErrors.push(String(e)));
  try {
   await page.goto(base+'#/newspaper',{waitUntil:'domcontentloaded',timeout:90000});
   await page.getByText(routeOneTitle,{exact:true}).waitFor({timeout:45000});
   assert.ok(paperCalls>=1);
  } finally { release(); }
  await page.getByRole('button',{name:'Daily Thanthi',exact:true}).click();
  await page.getByText(alternateTitle,{exact:true}).waitFor({timeout:45000});
  await page.getByText(/Publisher headlines recovered from the alternate publication/).waitFor();
  await page.getByRole('button',{name:'Indian Express',exact:true}).click();
  await page.getByText(missingTitle,{exact:true}).waitFor({timeout:45000});
  await page.getByText(/Matched publisher headlines from the current Sections feed/).waitFor();
  const dated=page.locator('time[datetime="'+new Date(indian.publishedAt).toISOString()+'"]');
  await dated.first().waitFor({timeout:15000});
  assert.equal(await page.getByText('Wrong publisher must not be relabeled',{exact:true}).count(),0);
  await page.getByRole('button',{name:'The Hindu',exact:true}).click();
  await page.getByText(routeOneTitle,{exact:true}).waitFor();
  assert.equal(await page.getByText('Do not replace the healthy publisher',{exact:true}).count(),0);
  assert.deepEqual(cssErrors,[]);
  console.log('Per-publisher fallback, nonblocking primary, and original dated headlines',viewport.width);
  await context.close();
 }
}finally{await browser?.close();server?.kill();}
