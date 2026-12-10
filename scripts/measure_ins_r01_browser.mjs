import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const out='artifacts/ins-r01',baseline=process.env.INS_R01_BASELINE_DIR;
if(!baseline)throw Error('INS_R01_BASELINE_DIR must identify compiled baseline');
const snapshot=JSON.parse(await fs.readFile('public/newsdata/insight_latest.json','utf8'));
const fixed=new Date(Number(snapshot.fetchedAt)+120000);
const variants=[{name:'baseline',dir:path.resolve(baseline,'dist'),port:4197},{name:'candidate',dir:path.resolve('dist'),port:4196}];
const servers=[],rows=[];let browser;await fs.mkdir(out,{recursive:true});
try{
 for(const v of variants){
  const p=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(v.port),'--strictPort','--base','/','--outDir',v.dir],{stdio:'inherit'});servers.push(p);
  for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:'+v.port+'/')).ok)break;}catch{}if(i===59)throw Error('Preview unavailable '+v.name);await new Promise(r=>setTimeout(r,500));}
 }
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:1440,height:900},{width:390,height:844}])for(let repetition=0;repetition<3;repetition++)for(const v of (repetition%2===0?variants:[...variants].reverse())){
  const context=await browser.newContext({viewport,serviceWorkers:'block'}),page=await context.newPage();
  const errors=[],requests=[];page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>{if(/\/newsdata\/insight_latest\.json(?:\?|$)/.test(r.url()))requests.push(r.url());});
  await page.clock.setFixedTime(fixed);
  const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');
  try{for(const warmth of ['cold','warm']){
   const start=performance.now();
   try{
    if(warmth==='cold')await page.goto('http://127.0.0.1:'+v.port+'/#/insight',{waitUntil:'domcontentloaded',timeout:90000});else await page.reload({waitUntil:'domcontentloaded',timeout:90000});
    const cards=page.locator(v.name==='candidate'?'[data-insight-briefing] .ib-event':'.icard[data-top="true"]');await cards.first().waitFor({state:'visible',timeout:120000});
    const initialMs=performance.now()-start,metrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
    rows.push({variant:v.name,viewport:viewport.width,repetition,warmth,initialMs,cards:await cards.count(),heapBytes:metrics.JSHeapUsedSize,workerCount:page.workers().length,requests:requests.length,errors:[...errors],status:errors.length?'FAIL':'PASS'});
    if(repetition===0&&warmth==='cold')await page.screenshot({path:out+'/paired-'+v.name+'-'+viewport.width+'.png',fullPage:true});
   }catch(e){rows.push({variant:v.name,viewport:viewport.width,repetition,warmth,status:'FAIL',error:String(e),errors:[...errors]});}
  }}finally{await context.close();}
 }
}finally{await browser?.close();for(const p of servers)p.kill();await fs.writeFile(out+'/paired-startup.json',JSON.stringify({snapshotRows:snapshot.stories.length,fetchedAt:snapshot.fetchedAt,contentHash:snapshot.contentHash,rows},null,2));}
assert.equal(rows.length,24);
