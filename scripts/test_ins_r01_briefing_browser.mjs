import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const base='http://127.0.0.1:4196/';
const snapshot=JSON.parse(await fs.readFile('public/newsdata/insight_latest.json','utf8'));
const dir='artifacts/ins-r01';
await fs.mkdir(dir,{recursive:true});
const preview=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4196','--strictPort','--base','/'],{stdio:'inherit'});
let browser;
const outcomes=[];
try{
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{} if(i===59)throw Error('Preview unavailable');await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport,serviceWorkers:'block'});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const requests=[];page.on('request',r=>{if(/\/newsdata\/insight_latest\.json(?:\?|$)/.test(r.url()))requests.push(r.url());});
  await page.clock.setFixedTime(new Date(Number(snapshot.fetchedAt)+120000));
  const start=performance.now();
  try{
   await page.goto(base+'#/insight',{waitUntil:'domcontentloaded',timeout:90000});
   const list=page.getByRole('region',{name:'Ranked events'});
   await list.getByRole('button').first().waitFor({timeout:120000});
   const initialMs=performance.now()-start;
   const count=await list.getByRole('button').count();
   const first=list.getByRole('button').first();
   const title=(await first.locator('strong').innerText()).trim();
   const sourceRequests=requests.length;
   const search=page.getByRole('searchbox',{name:'Search stories'});
   await search.fill(title);
   await list.getByRole('button').first().waitFor();
   assert.equal(await list.getByRole('button').count(),1);
   await search.fill('');
   await first.click();
   const detail=page.getByRole('article',{name:'Event briefing'});
   const timings=[],scenarios=[];
   const record=name=>scenarios.push({name,status:'PASS'});
   record('actual list startup');record('search exact headline');record('selected event opened');
   for(const view of ['Overview','Timeline','Perspectives','Sources']){
    const t=performance.now();
    if(view!=='Overview')await detail.getByRole('button',{name:view,exact:true}).click();
    assert.ok(await detail.getByRole('region',{name:'Overview',exact:true}).isVisible());
    await detail.getByRole('region',{name:view,exact:true}).waitFor();
    if(view==='Overview'){
      await detail.locator('.ib-crisp').waitFor();
      await detail.getByText('Full reporting and evidence',{exact:true}).click();
      const assertion=detail.locator('.ib-assertion');
      await assertion.waitFor();
      assert.match(await assertion.innerText(),/^(Reported assertion|Related report)/);
      const executive=detail.getByRole('region',{name:'Executive summary'});await executive.waitFor();
      const excerpts=await executive.locator('.ib-source-excerpt p').allTextContents();if(excerpts.length){const supplied=executive.getByText('Full supplied excerpt',{exact:true});await supplied.click();const full=await executive.locator('.ib-context p').innerText();for(const excerpt of excerpts)assert.ok(full.includes(excerpt),'selected source sentence missing from full excerpt');await supplied.click();}
      await detail.getByRole('region',{name:'Evidence and limitations'}).waitFor();record('source-attributed executive summary and evidence');
      if(viewport.width===390){
        const bounds=await detail.locator('.ib-reader-actions button').evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().top));
        assert.equal(new Set(bounds.map(n=>Math.round(n))).size,1,'three disclosure controls occupy one row');
      }
    }
    timings.push({view,ms:performance.now()-t});record('view '+view);
    await page.screenshot({path:dir+'/'+viewport.width+'-'+view+'.png',fullPage:true});
    if(view!=='Overview')await detail.getByRole('button',{name:view,exact:true}).click();
   }
   for(const link of await detail.getByRole('link').all())assert.match(await link.getAttribute('href'),/^https?:\/\//);
   record('valid source links');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'page overflow');record('no horizontal overflow');
   if(viewport.width<720){await page.getByRole('button',{name:'All stories'}).click();await list.getByRole('button').first().waitFor();}else{await detail.getByRole('region',{name:'Overview',exact:true}).waitFor();}record('return navigation');
   assert.equal(requests.length,sourceRequests,'local interactions triggered new Insight acquisition');
   assert.deepEqual(errors,[]);record('no extra acquisition or page errors');
   outcomes.push({viewport,count,initialMs,timings,scenarios,sourceRequests,afterInteractionRequests:requests.length,status:'PASS'});
  }catch(error){outcomes.push({viewport,status:'FAIL',error:String(error),pageErrors:errors});await page.screenshot({path:dir+'/'+viewport.width+'-failure.png',fullPage:true}).catch(()=>{});}
  finally{await context.close();}
 }
}finally{await browser?.close();preview.kill();await fs.writeFile(dir+'/browser.json',JSON.stringify({snapshotFetchedAt:snapshot.fetchedAt,rows:snapshot.stories.length,outcomes},null,2));}
assert.equal(outcomes.filter(x=>x.status==='PASS').length,2);
