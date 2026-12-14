// Candidate app, actual Chromium background worker, genuine RSS bytes over HTTPS.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {normalizedHeadline} from './publication_novelty.mjs';
import {startPublicationBrowserServers} from './shared_publication_browser_server.mjs';
const out='artifacts/streaming-sections-browser';
await mkdir(out,{recursive:true});
const liveEnv={LIVE_MAX_FEEDS:'10',LIVE_FEEDS_PER_SECTION:'1',LIVE_CONCURRENCY:'3',LIVE_TIMEOUT_MS:'5000',LIVE_MAX_SUBREQUESTS:'20',LIVE_MAX_REDIRECTS:'1',LIVE_MAX_FEED_BYTES:'250000'};
const servers=await startPublicationBrowserServers(resolve('dist'),{liveEnv});
const browser=await chromium.launch({headless:true,...(process.env.NW_BROWSER?{executablePath:process.env.NW_BROWSER}:{})});
const results=[];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function eventually(fn,description,ms=40000){const end=Date.now()+ms;do{const result=await fn();if(result)return result;await wait(150);}while(Date.now()<end);throw Error(description);}
try{
 for(const width of [1366,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,ignoreHTTPSErrors:true});
  const page=await ctx.newPage(),workers=[],errors=[],start=servers.log.length;
  page.on('worker',w=>workers.push(w.url()));page.on('pageerror',e=>errors.push(e.message));
  const allowed=new Set([servers.origin,new URL(servers.shared).origin]);
  await ctx.route('**/*',r=>allowed.has(new URL(r.request().url()).origin)?r.continue():r.abort());
  await page.addInitScript(()=>{localStorage.setItem('preferSnapshots','true');if(!localStorage.getItem('dailyEventAI_settings'))localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:'classic'}));});
  let report={width,pass:false};
  try{
   await page.goto(servers.origin+servers.mounts[0]+'#/settings',{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:'Advanced',exact:true}).click({timeout:30000});
   await page.getByLabel('Public HTTPS publication root').fill(servers.shared);
   await page.getByLabel('Sections freshness policy').selectOption('live');
   await page.getByLabel('Stateless Sections live endpoint (HTTPS)').fill(servers.liveEndpoint);
   await page.getByLabel('Live acquisition computation').selectOption('stream');
   await page.getByLabel('Live acquisition budget (ms; blank uses existing deadline)').fill('20000');
   const before=await page.evaluate(()=>performance.timeOrigin);
   await page.getByRole('button',{name:'Save publication settings',exact:true}).click();
   await page.getByText('Saved. New requests use these settings; existing content remains visible.',{exact:true}).waitFor();
   await page.evaluate(()=>{location.hash='/';});
   await eventually(()=>workers.some(url=>url.includes('browserLiveFeed.worker')),'Streaming browser worker was not launched');
   const receipts=()=>servers.log.slice(start).filter(row=>row.file.startsWith('/live/feed/')&&row.status===200&&row.titles?.length);
   await eventually(()=>receipts().some(row=>row.lane==='world'),'No usable actual World feed received');
   const bundledTitles=new Set([servers.sections,...servers.historical].flatMap(snapshot=>Object.values(snapshot.sections||{}).flat()).map(row=>normalizedHeadline(row.title||row.headline)));
   const headlines=()=>receipts().filter(row=>row.lane==='world'||row.lane==='topStories').flatMap(row=>row.titles).filter(title=>!bundledTitles.has(normalizedHeadline(title)));
   const match=await eventually(async()=>{
     const rows=await page.locator('#world-news article,#top-stories article').allTextContents();
     return headlines().find(title=>normalizedHeadline(title).length>=20&&rows.some(row=>normalizedHeadline(row).includes(normalizedHeadline(title))));
   },'No genuine acquired new-only headline found in the visible home sections');
   assert.equal(await page.evaluate(()=>performance.timeOrigin),before);
   assert.deepEqual(errors,[]);
   report={width,pass:true,workers,receipts:receipts().map(({lane,titles,bytes})=>({lane,count:titles.length,bytes})),matchedHeadline:match,documentUnchanged:true};
  }catch(error){report={...report,error:error.message,workers,errors};}
  await page.screenshot({path:out+'/live-'+width+'.png'}).catch(()=>{});
  results.push(report);console.log('STREAM_BROWSER '+JSON.stringify(report));await ctx.close();
 }
}finally{await browser.close();await servers.close();await writeFile(out+'/results.json',JSON.stringify({scope:'local candidate app plus actual RSS relay; not deployed Cloudflare',results},null,2));}
assert.ok(results.every(row=>row.pass),JSON.stringify(results));
