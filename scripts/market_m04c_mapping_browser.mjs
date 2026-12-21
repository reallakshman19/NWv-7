import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const dir=process.argv[2],base=process.env.MARKET_BROWSER_URL||'http://127.0.0.1:5176/';
const browser=await chromium.launch({headless:true,executablePath:process.env.MARKET_BROWSER_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})});
const context=await browser.newContext({viewport:{width:1420,height:900},serviceWorkers:'block',ignoreHTTPSErrors:true}),page=await context.newPage(),results=[];
try{
 await page.goto(base+'#/markets?view=portfolio',{waitUntil:'domcontentloaded'});const port=page.locator('.portfolio-workspace');if(!await port.isVisible())await page.getByRole('button',{name:/Portfolio/i}).first().click();await port.waitFor();
 await port.getByRole('button',{name:'Import File'}).click();const dialog=page.getByRole('dialog',{name:'Import Portfolio Data'});await dialog.getByRole('button',{name:'CSV (Ledger Only)'}).click();
 await dialog.getByLabel('Import File').setInputFiles({name:'bulk.csv',mimeType:'text/csv',buffer:await fs.readFile(path.join(dir,'raw/nse-bulk.body'))});
 const summary=dialog.getByText('Map columns from another CSV format',{exact:true});await summary.click();
 for(const [label,value] of [['Trade side','4'],['Instrument symbol / code','1'],['Trade date column','0'],['Quantity column','5'],['Price column','6'],['Exchange if no column','NSE'],['Fees if no column','CONFIRMED_ZERO'],['Source date format','DMY_MON'],['Trade side format','WORDS']])await dialog.getByLabel(label,{exact:true}).selectOption(value);
 await dialog.getByRole('button',{name:'Preview mapped CSV'}).click();const receipt=dialog.getByText(/165\/165 valid rows/);await receipt.waitFor();await receipt.screenshot({path:path.join(dir,'actual-disclosure-count.png')});results.push('165 actual rows mapped');
 await dialog.getByRole('button',{name:'Use mapped CSV'}).click();await dialog.getByText(/Mapped data prepared/).waitFor();assert.equal(await summary.locator('..').evaluate(e=>e.open),false);assert.match(await dialog.locator('#import-content').inputValue(),/^Type,Exchange,Symbol,Date/);results.push('mapped CSV prepared; original mapping collapsed');
 await page.screenshot({path:path.join(dir,'desktop-actual-disclosure-preview.png')});
 await summary.click();assert.equal(await dialog.getByLabel('Trade side',{exact:true}).inputValue(),'');results.push('old header index reset');
 await dialog.locator('#import-content').fill('Type,Exchange,Symbol,Date,Quantity,Price,Fee\n');assert.equal(await dialog.getByText(/Mapped data prepared/).count(),0);results.push('edited input invalidates prepared receipt');
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+3));results.push('mobile overflow check');
}finally{await fs.writeFile(path.join(dir,'mapping-browser-delta.json'),JSON.stringify({passed:results.length,results},null,2));await browser.close();}
