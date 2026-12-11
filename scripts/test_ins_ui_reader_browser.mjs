import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const base='http://127.0.0.1:4197/',dir='artifacts/ins-ui';
const snapshot=JSON.parse(await fs.readFile('public/newsdata/insight_latest.json','utf8'));
await fs.mkdir(dir,{recursive:true});
const preview=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4197','--strictPort','--base','/'],{stdio:'inherit'});
const results=[];let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}if(i===59)throw Error('Preview unavailable');await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true});
 for(const width of [360,390,1280,1440]){
  const context=await browser.newContext({viewport:{width,height:width<720?844:900},serviceWorkers:'block'});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.clock.setFixedTime(new Date(Number(snapshot.fetchedAt)+120000));
  const row={width,checks:[],imageStats:[],errors};results.push(row);
  try{
   await page.goto(base+'#/insight',{waitUntil:'domcontentloaded',timeout:90000});
   const list=page.getByRole('region',{name:'Ranked events'});
   const first=list.locator('.ib-event').first();await first.waitFor({timeout:120000});await first.click();
   const detail=page.getByRole('article',{name:'Event briefing'});await detail.waitFor();
   async function capture(name){
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'page overflow '+name);
    assert.ok(await detail.locator('h2').isVisible());
    const images=await detail.locator('figure[data-story-photo]').evaluateAll(nodes=>nodes.map(n=>({state:n.dataset.photoState,src:n.querySelector('img')?.getAttribute('src'),credit:n.querySelector('figcaption')?.textContent||''})));
    assert.equal(new Set(images.map(i=>i.src)).size,images.length,'duplicate photo within reader');
    for(const i of images.filter(i=>i.state==='decoded'))assert.ok(i.credit.includes('Image supplied by'),'missing photo credit');
    row.imageStats.push({name,images});row.checks.push(name);
    await page.screenshot({path:dir+'/'+width+'-'+name+'.png',fullPage:true});
   }
   for(const view of ['Overview','Timeline','Perspectives','Sources']){
    await detail.getByRole('button',{name:view,exact:true}).click();
    await detail.getByRole('region',{name:view,exact:true}).waitFor();
    if(view==='Overview')assert.ok((await detail.locator('.ib-finding').count())<=2,'brief exceeds two findings');
    await capture(view);
   }
   await detail.getByRole('button',{name:'Overview',exact:true}).click();
   await detail.getByText('Full reporting and evidence',{exact:true}).click();
   await detail.getByRole('region',{name:'Evidence and limitations'}).waitFor();await capture('evidence');
   if(width<720){await page.getByRole('button',{name:'All stories'}).click();await first.waitFor();}
   await page.getByText('Reading options',{exact:true}).click();
   await page.getByLabel('Images',{exact:true}).selectOption('off');
   if(width<720)await first.click();
   await detail.getByRole('region',{name:'Overview',exact:true}).waitFor();
   assert.equal(await detail.locator('figure[data-story-photo]').count(),0);
   await capture('text-only');
   assert.deepEqual(errors,[]);row.status='PASS';
  }catch(e){row.status='FAIL';row.error=String(e);await page.screenshot({path:dir+'/'+width+'-failure.png',fullPage:true}).catch(()=>{});}
  finally{await context.close();}
 }
}finally{await browser?.close();preview.kill();await fs.writeFile(dir+'/browser.json',JSON.stringify({snapshotFetchedAt:snapshot.fetchedAt,results},null,2));}
console.log('INS_UI_BROWSER',JSON.stringify(results.map(r=>({width:r.width,checks:r.checks.length,status:r.status,error:r.error}))));
assert.equal(results.filter(r=>r.status==='PASS').length,4);
