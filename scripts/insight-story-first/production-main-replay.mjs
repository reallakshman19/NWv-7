import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,mkdtemp,cp,symlink,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {preview} from 'vite';
import {chromium} from 'playwright';
import {performance} from 'node:perf_hooks';
const [out,arg]=process.argv.slice(2),count=Number(arg);
if(!out||!Number.isInteger(count)||count<1)throw Error('Output and repetitions required');
const baseline='0ffd19cb694ff4be1f3921b9289f049c7cc2235f',root=process.cwd(),temp=await mkdtemp(join(tmpdir(),'insight-main-')),work=join(temp,'baseline');
const run=(program,args,cwd=root)=>execFileSync(program,args,{cwd,stdio:'inherit'});
let browser,servers=[];const report={baseline,count,scope:'production builds, same archived newsdata, fresh context per sample',results:[]};
await mkdir(out,{recursive:true});
try{
 run('git',['fetch','--depth=1','origin',baseline]);run('git',['worktree','add','--detach',work,baseline]);
 await cp(join(root,'public/newsdata'),join(work,'public/newsdata'),{recursive:true});
 if((await readFile(join(root,'package-lock.json'),'utf8'))===(await readFile(join(work,'package-lock.json'),'utf8')))await symlink(join(root,'node_modules'),join(work,'node_modules'),'dir');
 else run('npm',['ci','--ignore-scripts','--no-audit','--no-fund'],work);
 run('npm',['run','build'],work);run('npm',['run','build'],root);
 for(const [i,dir] of [work,root].entries())servers.push(await preview({root:dir,configFile:false,build:{outDir:'dist'},preview:{host:'127.0.0.1',port:4180+i,strictPort:true}}));
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const row={viewport,baseline:[],candidate:[]};report.results.push(row);
  for(let i=0;i<count;i++)for(const index of (i%2?[1,0]:[0,1])){
   const context=await browser.newContext({viewport}),page=await context.newPage(),requests=[];
   try{
    page.on('request',r=>requests.push(r.url()));const start=performance.now();
    await page.goto(servers[index].resolvedUrls.local[0]+'#/',{waitUntil:'domcontentloaded'});
    await page.locator('main.main-content').waitFor({timeout:30000});
    const shellMs=performance.now()-start;
    await page.waitForFunction(()=>document.querySelector('main.main-content')?.innerText.trim().length>0,{timeout:30000});
    const contentMs=performance.now()-start;
    const startup=await page.evaluate(()=>({navigation:performance.getEntriesByType('navigation').map(x=>({domContentLoaded:x.domContentLoadedEventEnd,responseEnd:x.responseEnd})),resources:performance.getEntriesByType('resource').map(x=>({path:new URL(x.name).pathname,type:x.initiatorType,bytes:x.transferSize,elapsed:x.duration}))}));
    let rankedMs=null,rankedIds=[];
    try{await page.locator('#top-stories [data-top-story-id]').first().waitFor({timeout:30000});rankedMs=performance.now()-start;rankedIds=await page.locator('#top-stories [data-top-story-id]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-top-story-id')));}catch(error){row.rankedUnavailable=(row.rankedUnavailable||0)+1;}
    row[index?'candidate':'baseline'].push({shellMs,contentMs,rankedMs,rankedIds,startup,insightRequests:requests.filter(u=>/insight_story_first|InsightStoryFirstPage|InsightPage-/.test(u)).length});
   }finally{await context.close();}
  }
  const p95=(a,key)=>a.map(x=>x[key]).sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1];
  const rankedP95=values=>values.every(v=>Number.isFinite(v.rankedMs))?p95(values,'rankedMs'):null;
  row.ranked={baselineSamples:row.baseline.filter(v=>v.rankedMs!==null).length,candidateSamples:row.candidate.filter(v=>v.rankedMs!==null).length,baselineP95:rankedP95(row.baseline),candidateP95:rankedP95(row.candidate),orderParity:row.baseline.every((v,i)=>v.rankedIds.length&&JSON.stringify(v.rankedIds)===JSON.stringify(row.candidate[i]?.rankedIds))};
  row.p95={baselineShell:p95(row.baseline,'shellMs'),candidateShell:p95(row.candidate,'shellMs'),baselineContent:p95(row.baseline,'contentMs'),candidateContent:p95(row.candidate,'contentMs')};
 }
}catch(error){report.error=String(error);process.exitCode=1;}
finally{
 await writeFile(join(out,'production-main-replay.json'),JSON.stringify(report,null,2));
 await browser?.close();for(const s of servers)await new Promise(resolve=>s.httpServer.close(resolve));
 try{run('git',['worktree','remove','--force',work]);}catch{}await rm(temp,{recursive:true,force:true});
}
console.log(JSON.stringify(report));
