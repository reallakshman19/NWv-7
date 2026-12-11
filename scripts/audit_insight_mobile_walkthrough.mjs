import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const dir='artifacts/ins-ui/walkthrough', base='http://127.0.0.1:4198/';
await fs.mkdir(dir,{recursive:true});
const publication=JSON.parse(await fs.readFile('public/newsdata/insight_latest.json','utf8'));
const preview=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4198','--strictPort','--base','/'],{stdio:'inherit'});
const results=[];
let browser;
try {
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}if(i===59)throw Error('Preview unavailable');await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true});
 for(const width of [320,360,390,430,1280]){
  const mobile=width<721, context=await browser.newContext({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
  const page=await context.newPage(),errors=[];
  const row={width,mobile,checks:[],errors};results.push(row);
  page.on('pageerror',e=>errors.push(String(e)));
  const check=async(name,fn)=>{try{const detail=await fn();row.checks.push({name,pass:true,detail});}catch(e){row.checks.push({name,pass:false,error:String(e)});}};
  const require=(value,message)=>{if(!value)throw Error(message);};
  const screenshot=name=>page.screenshot({path:dir+'/'+width+'-'+name+'.png'});
  try{
   // Real archived publication, frozen only to its own publication clock.
   await page.clock.setFixedTime(new Date(Number(publication.fetchedAt)+120000));
   await page.goto(base+'#/insight',{waitUntil:'domcontentloaded',timeout:90000});
   const list=page.getByRole('region',{name:'Ranked events'}),lanes=page.getByRole('navigation',{name:'Insight reading scope'});
   const cards=list.locator('.ib-story-card'),first=cards.first();
   await first.waitFor({timeout:120000});
   await screenshot('01-entry');
   await check('C1 compact navigation and touch targets',async()=>{
    const boxes=await lanes.locator(':scope > button').evaluateAll(ns=>ns.map(n=>{const b=n.getBoundingClientRect(),s=getComputedStyle(n);return {label:n.innerText,x:b.x,y:b.y,w:b.width,h:b.height,font:parseFloat(s.fontSize)};}));
    require(boxes.length===6,'six scopes missing');
    if(mobile){require(new Set(boxes.map(b=>Math.round(b.y))).size===2,'not two rows');require(boxes.every(b=>b.h>=43&&b.font<=14&&b.x>=0&&b.x+b.w<=width+2),'button size/overflow');}
    return boxes;
   });
   await check('C2 scroll through actual story cards',async()=>{
    const count=await cards.count();require(count>1,'insufficient stories');
    const samples=[];
    for(let i=0;i<Math.min(10,count);i++){
     const button=cards.nth(i).locator('button.ib-event');await button.scrollIntoViewIfNeeded();
     const value=await button.evaluate(n=>{const b=n.getBoundingClientRect(),s=getComputedStyle(n.closest('.ib-list'));const x=Math.max(1,Math.min(innerWidth-1,b.left+b.width/2)),y=Math.max(1,Math.min(innerHeight-1,b.top+Math.min(b.height/2,20)));const hit=document.elementFromPoint(x,y);return {headline:n.querySelector('strong')?.textContent,y:b.y,h:b.height,hit:n.contains(hit),listOverflow:s.overflowY,listMaxHeight:s.maxHeight};});
     samples.push(value);
    }
    await screenshot('02-scrolled');
    if(mobile)require(samples.every(s=>s.listMaxHeight==='none'&&s.listOverflow==='visible'),'nested clipping persists');
    require(samples.every(s=>s.hit),'story is covered or clipped');
    return samples;
   });
   await check('C3 story open, back, and return scroll',async()=>{
    const button=cards.nth(Math.min(3,(await cards.count())-1)).locator('button.ib-event');
    await button.scrollIntoViewIfNeeded();
    const before=await button.evaluate(n=>n.getBoundingClientRect().top);
    const headline=await button.locator('strong').innerText();
    await button.click();
    const detail=page.getByRole('article',{name:'Event briefing'});await detail.waitFor();
    await page.waitForTimeout(150);
    await screenshot('03-reader');
    if(mobile){const top=await detail.locator('h2').evaluate(n=>{const b=n.getBoundingClientRect();return {y:b.top,bottom:b.bottom,viewport:innerHeight};});require(top.y>=0&&top.bottom<=top.viewport,'reader headline starts outside viewport '+JSON.stringify(top));}
    require((await detail.locator('h2').innerText()).trim()===headline.trim(),'wrong headline');
    if(mobile){await page.getByRole('button',{name:'All stories'}).click();await button.waitFor();await page.waitForTimeout(150);await screenshot('03b-return');const after=await button.evaluate(n=>n.getBoundingClientRect().top);require(Math.abs(after-before)<=40,'scroll restore '+before+' -> '+after);return {headline,before,after};}
    return {headline,before};
   });
   await check('C4 six scope buttons respond',async()=>{
    if(mobile&&await page.getByRole('button',{name:'All stories'}).isVisible())await page.getByRole('button',{name:'All stories'}).click();
    const output=[];
    for(const button of await lanes.locator(':scope > button').all()){
     const label=await button.innerText();await button.click();require(await button.getAttribute('aria-pressed')==='true','scope not selected '+label);output.push({label,cards:await cards.count()});
    }
    await lanes.locator(':scope > button').first().click();return output;
   });
   await check('C5 filters, reading options, diagnostics',async()=>{
    const query=page.getByRole('searchbox',{name:'Search stories'});const selects=page.locator('.ib-toolbar select');
    const title=await first.locator('strong').innerText();await query.fill(title);require(await cards.count()>0,'search did not return actual title');await query.fill('');
    const values=[];for(const select of await selects.all()){const options=await select.locator('option').all();if(options.length>1){await select.selectOption({index:1});values.push(await select.inputValue());await select.selectOption({index:0});}}
    const reading=page.locator('.ib-reading-options');await reading.locator('summary').click();const images=page.getByLabel('Images',{exact:true});await images.selectOption('off');require(await list.locator('figure[data-story-photo]').count()===0,'images still present');await images.selectOption('on');await reading.locator('summary').click();
    const diagnostics=page.locator('.insight-reader-diagnostics');await diagnostics.locator('summary').click();require(await diagnostics.getAttribute('open')!==null,'diagnostics did not open');await diagnostics.locator('summary').click();require(await diagnostics.getAttribute('open')===null,'diagnostics did not close');
    return {searched:title,filters:values};
   });
   await check('G1 image credit is symbol-only, attribution retained',async()=>{
    const figures=page.locator('.ib-root figure[data-story-photo]:visible');
    const probes=[];
    for(let i=0;i<Math.min(10,await figures.count());i++){
      const f=figures.nth(i);
      try{await f.scrollIntoViewIfNeeded({timeout:2000});await f.locator('img').evaluate(n=>n.decode(),undefined,{timeout:2000});}catch(e){probes.push(String(e));}
    }
    const credits=await page.locator('figure[data-photo-state="decoded"]:visible figcaption').evaluateAll(ns=>ns.map(n=>({text:n.textContent,aria:n.querySelector('[aria-label]')?.getAttribute('aria-label'),url:n.querySelector('a')?.href,position:getComputedStyle(n).position})));
    require(credits.every(x=>x.text.trim()==='ⓘ'&&x.aria&&x.position==='absolute'),'visible prose or missing attribution');
    require(credits.length>0,'no decoded publisher photo observed; attribution not proven');
    return {credits,probes};
   });
   await check('G2 viewport and errors',async()=>{
    const value=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,diagnosticOpen:document.querySelector('.insight-reader-diagnostics')?.open}));
    require(value.scrollWidth<=value.width+2,'horizontal overflow');require(errors.length===0,'runtime errors');return value;
   });
   await screenshot('04-final');
  }catch(e){row.error=String(e);await screenshot('failure').catch(()=>{});}
  finally{await context.close();await fs.writeFile(dir+'/walkthrough.json',JSON.stringify({publicationFetchedAt:publication.fetchedAt,results},null,2));}
 }
}finally{await browser?.close();preview.kill();}
console.log('INSIGHT_USER_WALKTHROUGH',JSON.stringify(results.map(r=>({width:r.width,checks:r.checks.map(c=>({name:c.name,pass:c.pass,error:c.error})),error:r.error}))));
