import { spawn } from 'node:child_process'; import { chromium } from 'playwright'; import { readFileSync, mkdirSync } from 'node:fs';
const tag=process.env.TAG, PORT=43092, BASE=`http://127.0.0.1:${PORT}/`; mkdirSync('shots',{recursive:true});
const pub=JSON.parse(readFileSync('public/data/weather_snapshot.json','utf8')); const st=Date.now()-42*60000; pub.fetchedAt=st; for(const r of Object.values(pub)) if(r?.current) r.fetchedAt=st;
const s=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--outDir',process.env.OUT,'--host','127.0.0.1','--port',String(PORT),'--strictPort','--base','/'],{stdio:'ignore'});
for(let i=0;i<80;i++){try{if((await fetch(BASE)).ok)break}catch{} await new Promise(d=>setTimeout(d,250))}
const b=await chromium.launch();
await Promise.all([['#/weather','page'],['#/','main']].flatMap(([h,n])=>['dark','light'].map(async theme=>{
 const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',colorScheme:theme});
 await c.route('**/*',async r=>{const u=r.request().url(); if(u.includes('open-meteo.com')){await new Promise(d=>setTimeout(d,20000));return r.abort().catch(()=>{})} if(u.includes('/data/weather_snapshot.json'))return r.fulfill({json:pub}); return u.startsWith(BASE)?r.continue():r.abort()});
 await c.addInitScript(t=>{localStorage.setItem('dailyEventAI_settings',JSON.stringify({fontSize:26,theme:t,weather:{cities:['chennai','trichy','muscat'],activeCity:'chennai'}}));localStorage.setItem('newsapp.diagnostics.visible','off')},theme);
 const p=await c.newPage(); await p.goto(BASE+h,{waitUntil:'domcontentloaded'}); await p.waitForTimeout(6000);
 if(n==='main') await p.locator('[data-quick-weather]').first().scrollIntoViewIfNeeded({timeout:4000}).catch(()=>{});
 await p.waitForTimeout(400); await p.screenshot({path:`shots/${tag}-${n}-${theme}.jpg`,type:'jpeg',quality:70,scale:'css'}); console.log('@@OUT',tag,n,theme);
})));
await b.close(); s.kill();
