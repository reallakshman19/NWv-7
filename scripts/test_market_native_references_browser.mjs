import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const externalBase=process.env.MARKET_NATIVE_PUBLIC_URL;
const base=externalBase||'http://127.0.0.1:4194/';
const fixed=new Date('2026-12-05T06:45:00Z');
const code='122639';
const server=externalBase?null:spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4194','--strictPort','--base','/'],{stdio:'inherit'});
let browser;
try {
  for(let i=0;i<50;i++){
    try{if((await fetch(base,{signal:AbortSignal.timeout(2000)})).ok)break;}catch{}
    if(i===49)throw Error('Market preview did not start');
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  browser=await chromium.launch({headless:true,...(process.env.MARKET_BROWSER_EXECUTABLE?
    {executablePath:process.env.MARKET_BROWSER_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}: {})});
  const publicAssets=new Map();
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
    await ctx.addInitScript(code=>localStorage.setItem('newsapp.market-saved-funds.v1',JSON.stringify([code])),code);
    const fxCalls=[], fundCalls=[];
    let limitFund=false;
    await ctx.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      const allowCors={'access-control-allow-origin':'*'};
      if(url.hostname==='api.frankfurter.dev'&&url.pathname==='/v2/rates'){
        const b=url.searchParams.get('base')?.toUpperCase();
        if(['EUR','GBP'].includes(b)){
          assert.equal(url.searchParams.get('providers'),'ecb');
          assert.equal(url.searchParams.get('quotes'),'inr');
          fxCalls.push(b);
          if(b==='GBP')return route.fulfill({status:503,headers:allowCors});
          return route.fulfill({headers:allowCors,json:[{date:'2026-12-03',base:b,quote:'INR',rate:104.5123},{date:'2026-12-04',base:b,quote:'INR',rate:105.1234}]});
        }
      }
      if(url.hostname==='api.mfapi.in'&&url.pathname==='/mf/'+code){
        fundCalls.push({start:url.searchParams.get('startDate'),end:url.searchParams.get('endDate')});
        if(limitFund)return route.fulfill({status:429,headers:{...allowCors,'retry-after':'120'},body:'Rate limited'});
        return route.fulfill({headers:allowCors,json:{status:'SUCCESS',
          meta:{scheme_code:Number(code),scheme_name:'Fixture Growth – exact scheme'},
          data:[{date:'04-12-2026',nav:'72.3456'},{date:'03-12-2026',nav:'71.2345'}]}});
      }
      if(!request.url().startsWith(base))return route.fulfill({status:503,headers:allowCors});
      if(!externalBase)return route.continue();
      if(!publicAssets.has(request.url()))publicAssets.set(request.url(),fetch(request.url(),{signal:AbortSignal.timeout(17000)})
        .then(async res=>({status:res.status,contentType:res.headers.get('content-type')||'application/octet-stream',body:Buffer.from(await res.arrayBuffer())}))
        .catch(()=>({status:503,body:'Unavailable in verification network'})));
      return route.fulfill(await publicAssets.get(request.url()));
    });
    const page=await ctx.newPage();
    await page.clock.setFixedTime(fixed);
    const errors=[];page.on('pageerror',error=>errors.push(String(error)));
    await page.goto(base+'#/market-classic',{waitUntil:'domcontentloaded'});
    const market=page.locator('#market-overview-content');
    await market.waitFor({timeout:90000});
    assert.equal(await page.locator('.market-today iframe').count(),0);
    assert.equal(fundCalls.length,0);
    const picker=market.getByLabel('FX history pair');
    await picker.selectOption('EUR');
    await market.getByRole('heading',{name:'EUR/INR trend',exact:true}).waitFor();
    await market.getByRole('button',{name:'Load 30-day history',exact:true}).click();
    await market.getByRole('img',{name:/EUR to INR: 2 daily reference points/}).waitFor();
    await market.getByText('View exact rates',{exact:true}).click();
    await market.getByText('105.1234',{exact:true}).waitFor();
    await picker.selectOption('GBP');
    await market.getByRole('heading',{name:'GBP/INR trend',exact:true}).waitFor();
    await market.getByRole('button',{name:'Load 30-day history',exact:true}).click();
    await market.getByText('GBP/INR history could not be loaded.',{exact:true}).waitFor();
    assert.equal(await market.getByRole('img',{name:/EUR to INR/}).count(),0);
    assert.deepEqual(fxCalls,['EUR','GBP']);
    const fundPanel=market.getByRole('heading',{name:'Mutual funds',exact:true}).locator('..').locator('..').locator('..');
    const row=market.getByRole('button',{name:/AMFI #122639/});
    await row.waitFor();
    assert.ok(await row.getByText('NAV unavailable',{exact:false}).count());
    await row.click();
    const dialog=page.getByRole('dialog');
    await dialog.getByRole('button',{name:'Load 14-day NAV history',exact:true}).click();
    await dialog.getByRole('img',{name:/AMFI scheme 122639: 2 reported NAV points/}).waitFor();
    await dialog.getByText('View exact NAVs',{exact:true}).click();
    await dialog.getByText('72.3456',{exact:true}).waitFor();
    assert.deepEqual(fundCalls,[{start:'2026-11-22',end:'2026-12-05'}]);
    limitFund=true;
    await dialog.getByRole('button',{name:'Check 14-day NAV history',exact:true}).click();
    await dialog.getByText(/MFapi rate limited.*Earlier observations remain visible/).waitFor();
    assert.equal(await dialog.getByRole('img',{name:/AMFI scheme 122639/}).count(),1);
    assert.equal(fundCalls.length,2);
    assert.deepEqual(errors,[]);
    assert.equal(await fundPanel.locator('iframe').count(),0);
    console.log('Native Market sources, exact table, provider failure and retention passed',viewport.width);
    await ctx.close();
  }
} finally { await browser?.close();server?.kill(); }
