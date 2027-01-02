import { spawn } from 'node:child_process'; import { chromium } from 'playwright'; import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('shots',{recursive:true}); const BASE='http://127.0.0.1:43093/', tag=process.env.TAG;
const snap=JSON.parse(readFileSync('public/newsdata/sections_latest.json','utf8'));
const s=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--outDir',process.env.OUT,'--host','127.0.0.1','--port','43093','--strictPort','--base','/'],{stdio:'ignore'});
for(let i=0;i<80;i++){try{if((await fetch(BASE)).ok)break}catch{} await new Promise(d=>setTimeout(d,250))}
const b=await chromium.launch();
await Promise.all([[360,26,'en','dark'],[390,26,'en','dark'],[390,26,'ta','light'],[1366,18,'en','dark']].map(async([w,f,l,theme])=>{
 const c=await b.newContext({viewport:{width:w,height:844},isMobile:w<600,hasTouch:w<600,serviceWorkers:'block'});
 await c.route('**/*',r=>r.request().url().startsWith(BASE)?r.continue():r.abort());
 await c.addInitScript(([l,f,theme])=>{localStorage.setItem('dailyEventAI_settings',JSON.stringify({uiMode:'classic',homeExecution:'on-demand',fontSize:f,language:l,theme}));localStorage.setItem('newsapp.diagnostics.visible','off')},[l,f,theme]);
 const p=await c.newPage(); await p.clock.setFixedTime(new Date(snap.fetchedAt+45*60000));
 try{
 await p.goto(BASE+'?preferSnapshots=true#/',{waitUntil:'domcontentloaded'}); await p.locator('#top-stories .mnc-evidence-row').first().waitFor({timeout:30000}); await p.waitForTimeout(1500);
 const info=await p.evaluate(()=>[...document.querySelectorAll('.story-evidence-controls')].map(e=>{const row=e.closest('.mnc-evidence-row');const b=e.querySelector('button');return [b.title,b.innerText.replace(/\s+/g,' '),row&&Math.round(row.scrollWidth-row.clientWidth),!!row?.querySelector('.mnc-badge--breaking')]}));
 console.log('@@OUT',tag,w,l,JSON.stringify(info.slice(0,40)));
 const rows=p.locator('#top-stories .mnc-evidence-row'); const n=await rows.count(); let pick=0,best=-1;
 for(let i=0;i<n;i++){const t=parseInt(await rows.nth(i).locator('button').first().innerText(),10)||0, br=await rows.nth(i).locator('.mnc-badge--breaking').count(); if(t*10+br>best){best=t*10+br;pick=i}}
 const row=rows.nth(pick); await row.evaluate(e=>e.scrollIntoView({block:'center'})); await p.waitForTimeout(400);
 await p.screenshot({path:`shots/${tag}-${w}-${l}-card.jpg`,type:'jpeg',quality:72,scale:'css'});
 await row.locator('button').first().click(); await p.waitForTimeout(700);
 await p.screenshot({path:`shots/${tag}-${w}-${l}-open.jpg`,type:'jpeg',quality:72,scale:'css'});
 }catch(e){console.log('@@OUT',tag,w,l,'ERR',String(e).slice(0,300)); await p.screenshot({path:`shots/${tag}-${w}-${l}-err.jpg`,type:'jpeg',quality:60}).catch(()=>{})}
})); await b.close(); s.kill();
