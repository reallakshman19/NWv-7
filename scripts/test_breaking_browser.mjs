import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
if(process.platform==='win32')assert.equal(path.parse(process.cwd()).root.toLowerCase(),'d:\\','Browser workspace must be D:');
const base='http://127.0.0.1:4221';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4221','--strictPort','--base','/'],{stdio:'inherit'});
let browser;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try {
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await sleep(500);}
 assert.ok(ready,'Vite ready');
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/breaking-browser-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><div id="root"></div>'}));
 const page=await context.newPage();await page.goto(base+'/breaking-browser-test');
 await page.evaluate(async()=>{await import('/scripts/fixtures/breaking-browser-entry.jsx');});
 await page.getByText('Breaking one',{exact:true}).waitFor();
 await page.locator('.control-dot').nth(2).click();
 await page.getByText('Breaking three',{exact:true}).waitFor();
 await page.evaluate(()=>window.setBreakingRows(['one']));
 await page.getByText('Breaking one',{exact:true}).waitFor();
 await page.evaluate(()=>window.setBreakingRows([]));
 await page.locator('.breaking-news-banner').waitFor({state:'detached'});
 // Source placement guards against a layout-specific regression.
 const main=await readFile('src/pages/MainPage.jsx','utf8');
 assert.ok(main.indexOf('<BreakingNews items={breakingNews} />')<main.indexOf('<DataStateBoundary'));
 assert.equal((main.match(/<BreakingNews items=\{breakingNews\} \/>/g)||[]).length,1);
 console.log('Breaking News: actual component rotation/shrink/empty and shared layout placement passed');
} finally {await browser?.close();server.kill();}
