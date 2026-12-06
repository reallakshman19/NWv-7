import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const deployed=process.env.FOLLOWING_PUBLIC_URL;
const base=deployed||'http://127.0.0.1:4198/';
const start=Date.parse('2026-12-05T06:00:00Z');
const min=60000,hour=60*min;
const oldTitle='Muscat road closure from Qurum to Al Bustan';
const newTitle='Muscat road closure cancelled from Qurum to Al Bustan';
const localTitle='Muscat library reopens its reading room';
const target='https://timesofoman.com/article/following-browser-fixture';
const preview=deployed?null:spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4198','--strictPort','--base','/'],{stdio:'inherit'});
let browser;
try{
 for(let i=0;i<55;i++){try{if((await fetch(base,{signal:AbortSignal.timeout(2500)})).ok)break;}catch{}
  if(i===54)throw Error('Following preview did not start');await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({headless:true,...(process.env.FOLLOWING_BROWSER_EXECUTABLE?
  {executablePath:process.env.FOLLOWING_BROWSER_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']}: {})});
 const assets=new Map();
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport,serviceWorkers:'block'});
  await context.addInitScript(([url,title])=>{
   if(!localStorage.getItem('dailyEventAI_settings'))localStorage.setItem('dailyEventAI_settings',JSON.stringify({
    followedTopics:[{id:'muscat-browser',name:'Muscat',query:'Muscat',options:{timeRange:'1d'}}],
    readingHistory:[{id:'original-read',url,title,timestamp:Date.now()-60000}],
   }));
  },[target,oldTitle]);
  const requests={local:0,civic:0,search:0};
  let revision=false;
  await context.route('**/*',async route=>{
   const req=route.request(),url=req.url(),headers={'access-control-allow-origin':'*'};
   if(url.includes('/data/travel-local-')){
    requests.local++;
    if(!url.endsWith('/travel-local-muscat.json'))return route.fulfill({status:503,headers});
    return route.fulfill({headers,json:{schemaVersion:2,locationKey:'muscat',sourceMode:'github-rss-prefetch',
     sourceAuthority:'Google News RSS, publisher identified per story',retentionHours:36,successfulQueries:2,
     generatedAt:new Date(start-10*min).toISOString(),storyCount:2,stories:[
      {title:localTitle,url:'https://timesofoman.com/article/following-city-fixture',publishedAt:start-50*min,source:'Times of Oman'},
      {title:oldTitle,url:target,publishedAt:start-hour,source:'Times of Oman'},
     ]}});
   }
   if(/\/data\/civic\/(muscat|chennai)\.json/.test(url)){
    requests.civic++;
    const which=url.includes('muscat')?'muscat':'chennai';
    const row={cityId:'muscat',id:'civic-following-test',title:revision?newTitle:oldTitle,url:target,source:'Times of Oman',
     kind:'road',publishedAt:start-hour,expiresAt:start+5*hour,description:'Officially reported change in Muscat',
     ...(revision?{status:'resolved',updatedAt:start+15*min,updateKind:'resolved'}:{status:'notice'})};
    return route.fulfill({headers,json:{schemaVersion:1,cityId:which,fetchedAt:revision?start+15*min:start,items:which==='muscat'?[row]:[]}});
   }
   if(/news\.google\.com\/rss\/search|api\/topic/i.test(url))requests.search++;
   if(/sections_latest\.json|preview\/sections\/latest|buzz_retained_latest\.json/i.test(url))return route.fulfill({status:503,headers});
   if(!url.startsWith(base))return route.fulfill({status:503,headers});
   if(!deployed)return route.continue();
   if(!assets.has(url))assets.set(url,fetch(url,{signal:AbortSignal.timeout(17000)}).then(async res=>({
    status:res.status,contentType:res.headers.get('content-type')||'application/octet-stream',body:Buffer.from(await res.arrayBuffer())
   })).catch(()=>({status:503,body:'Unavailable in verification network'})));
   return route.fulfill(await assets.get(url));
  });
  const page=await context.newPage();
  await page.clock.install({time:new Date(start)});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(base+'#/following',{waitUntil:'domcontentloaded'});
  await page.getByText(localTitle,{exact:true}).waitFor({timeout:60000});
  await page.getByText(oldTitle,{exact:true}).waitFor({timeout:45000});
  assert.equal(await page.getByText(oldTitle,{exact:true}).count(),1);
  await page.getByText('Published city news',{exact:true}).first().waitFor();
  assert.equal(requests.search,0);
  revision=true;
  await page.clock.fastForward(16*min);
  await page.getByText(newTitle,{exact:true}).waitFor({timeout:60000});
  await page.getByText('Civic update',{exact:true}).waitFor();
  const recorded=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('newsapp.following.notice.v1')||'{}').seen?.filter(row=>row.civicRevision).length||0);
  assert.equal(await recorded(),1);
  assert.equal(await page.getByText(oldTitle,{exact:true}).count(),1);
  await page.getByRole('checkbox',{name:'Unread only'}).check();
  await page.getByText(newTitle,{exact:true}).waitFor();
  assert.equal(await page.getByText(oldTitle,{exact:true}).count(),0);
  await page.clock.fastForward(16*min);
  await page.getByText(newTitle,{exact:true}).waitFor();
  assert.equal(await recorded(),1,'Replaying the same Civic revision must not duplicate its notice');
  await page.clock.runFor(500);
  const before={...requests};
  await page.getByRole('button',{name:'Unfollow Muscat',exact:true}).click();
  await page.getByText('No topics followed yet',{exact:true}).waitFor();
  await page.clock.fastForward(25*min);
  assert.deepEqual(requests,before,'Passive Local/Civic watcher kept running after the last unfollow');
  assert.deepEqual(errors,[]);
  console.log('Following local+Civic, same-URL revisions, replay dedup and unfollow passed',viewport.width);
  await context.close();
 }
}finally{await browser?.close();preview?.kill();}
