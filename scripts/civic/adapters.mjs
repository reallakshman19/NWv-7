import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=p=>fileURLToPath(new URL(p,import.meta.url));
function python(args,input,timeout=45000){
 return new Promise((resolve,reject)=>{
  const child=spawn(process.env.CIVIC_PYTHON||'python',args,{stdio:['pipe','pipe','pipe'],windowsHide:true});
  let out=[],size=0,err='',done=false;
  const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);error?reject(error):resolve(result);};
  const timer=setTimeout(()=>{child.kill();finish(Error('document process timeout'));},timeout);
  child.on('error',e=>finish(e));
  child.stdout.on('data',b=>{size+=b.length;if(size>2_000_000){child.kill();finish(Error('document output too large'));}else out.push(b);});
  child.stderr.on('data',b=>{err=(err+b).slice(-500);});
  child.stdin.on('error',()=>{});
  child.on('close',code=>code===0?finish(null,Buffer.concat(out).toString('utf8')):finish(Error(err||'document process failed')));
  child.stdin.end(input);
 });
}
export async function structuredSource(source,now){
 const result=JSON.parse(await python([script('./structured_bridge.py'),source.collector,String(now)],null));
 if(!result.health?.ok)throw Error(result.health?.error||'source unavailable');
 return (result.items||[]).map(row=>({...row,sourceId:source.id,scope:'city',structured:true,firstSeenAt:row.observedAt||now}));
}
export async function documentText(bytes,mode,language='eng'){
 return python([script('./extract_document.py'),mode,language],bytes,80000);
}
export function browserReader(){
 let browser,launch;
 return {
  async read(url,hosts){
   if(process.env.CIVIC_BROWSER_AVAILABLE==='0')throw Error('browser unavailable');
   const allowed=u=>{try{const v=new URL(u);return v.protocol==='https:'&&!v.username&&!v.password&&hosts.some(h=>v.hostname===h||v.hostname.endsWith('.'+h));}catch{return false;}};
   if(!allowed(url))throw Error('browser source outside scope');
   if(!launch)launch=import('playwright').then(({chromium})=>chromium.launch({headless:true}));
   browser=await launch;
   const ctx=await browser.newContext({serviceWorkers:'block',acceptDownloads:false});
   try{
    await ctx.route('**/*',route=>!allowed(route.request().url())||['media','font','image'].includes(route.request().resourceType())?route.abort():route.continue());
    const page=await ctx.newPage(),res=await page.goto(url,{waitUntil:'domcontentloaded',timeout:18000});
    if(!res?.ok()||!allowed(page.url()))throw Error('browser navigation unavailable');
    await page.waitForLoadState('networkidle',{timeout:4000}).catch(()=>{});
    const text=await page.content();if(Buffer.byteLength(text)>3000000)throw Error('browser response too large');
    return {text,url:page.url()};
   }finally{await ctx.close();}
  },
  async close(){if(launch)await launch.catch(()=>{});await browser?.close();}
 };
}
