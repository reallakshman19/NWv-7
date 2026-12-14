// Launch Chromium itself, without Playwright's default automation switches.
// The real visibility event must still be observed; no property replacement.
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
export async function startNativeChromium(){
 const profile=await mkdtemp(join(tmpdir(),'nw-native-chromium-'));
 const executable=process.env.NW_BROWSER||chromium.executablePath();
 const processHandle=spawn(executable,['--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--no-sandbox','--ignore-certificate-errors','about:blank'],{stdio:'ignore'});
 let browser;
 const close=async()=>{await browser?.close().catch(()=>{});if(processHandle.exitCode===null)processHandle.kill();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100}).catch(()=>{});};
 try{
  let port;
  const until=Date.now()+20000;
  do{try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);}catch{}if(!port)await new Promise(r=>setTimeout(r,100));}while(!port&&Date.now()<until&&processHandle.exitCode===null);
  if(!port)throw Error('native Chromium DevTools port unavailable');
  browser=await chromium.connectOverCDP('http://127.0.0.1:'+port);
  return {browser,close};
 }catch(error){await close();throw error;}
}
