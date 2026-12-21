import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isAbsolute, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const HERE=new URL('./',import.meta.url);
const REQUIRED_PAIRS=60;
const MAX_BYTES=16*1024*1024;
const sha=data=>createHash('sha256').update(data).digest('hex');
const metricNames=['workerMs','eventToReplyMs','dispatchToReplyMs','replyToDomMs','clickActionMs','clickToResultMs','longTasks'];
const notRun=(reason,details={})=>({status:'NOT_RUN',reason,pairs_required:REQUIRED_PAIRS,pairs_completed:0,...details});

function confirm(condition,code){if(!condition)throw new Error(code);}

function preflight(python,manifest){
  const result=spawnSync(python,['-B',fileURLToPath(new URL('verify_market.py',HERE)),'benchmark-plan',manifest],{
    encoding:'utf8',maxBuffer:4*1024*1024,windowsHide:true,
    env:{...process.env,NW_MARKET_PRIVATE_BENCHMARK:'local-child-process',PYTHONUTF8:'1'},
  });
  if(result.error)throw new Error('LOCAL_PYTHON_UNAVAILABLE');
  let plan;
  try{plan=JSON.parse(result.stdout);}catch{throw new Error('INDEPENDENT_PREFLIGHT_FAILED');}
  if(result.status!==0||plan.status==='FAIL')throw new Error(plan.reason||'INDEPENDENT_PREFLIGHT_FAILED');
  return plan;
}

async function inputBytes(source){
  confirm(isAbsolute(source.path)&&source.original_bytes>0&&source.original_bytes<=MAX_BYTES,'INVALID_AUTHORIZED_FILE');
  confirm(relative(source.path,await realpath(source.path))==='','AUTHORIZED_FILE_PATH_CHANGED');
  const file=await open(source.path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
  try{
    const before=await file.stat();
    confirm(before.isFile()&&before.size===source.original_bytes,'AUTHORIZED_FILE_SIZE_CHANGED');
    const bytes=Buffer.alloc(before.size);
    let read=0;
    while(read<bytes.length){
      const {bytesRead}=await file.read(bytes,read,bytes.length-read,read);
      confirm(bytesRead>0,'AUTHORIZED_FILE_SIZE_CHANGED');
      read+=bytesRead;
    }
    const after=await file.stat();
    confirm(after.size===before.size&&sha(bytes)===source.original_sha256,'AUTHORIZED_FILE_FINGERPRINT_CHANGED');
    return bytes;
  }finally{await file.close();}
}

async function buildWorker(){
  const {build}=await import('vite');
  const result=await build({configFile:false,envFile:false,logLevel:'silent',publicDir:false,build:{
    write:false,target:'es2022',minify:'esbuild',lib:{entry:fileURLToPath(new URL('history-worker.js',HERE)),formats:['es']},
  }});
  const files=Array.isArray(result)?result[0].output:result.output;
  const worker=files.find(file=>file.type==='chunk'&&file.isEntry);
  confirm(worker&&files.length===1,'BENCHMARK_WORKER_BUNDLE_FAILED');
  return worker.code;
}

function localServer(worker,pageScript){
  const assets=new Map([
    ['/',['text/html','<!doctype html><meta charset="utf-8"><title>Local history query check</title><input type="file" id="report" hidden><button id="run">Run history query</button><output id="result"></output><script src="/runner.js" type="module"></script>']],
    ['/subject.js',['application/javascript',worker]],['/runner.js',['application/javascript',pageScript]],
  ]);
  return createServer((request,response)=>{
    const asset=assets.get(request.url);
    if(request.method!=='GET'||!asset){response.writeHead(404).end();return;}
    response.writeHead(200,{'Content-Type':asset[0],'Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'none'"}).end(asset[1]);
  });
}

function listen(server){
  return new Promise((resolve,reject)=>{
    server.once('error',reject);server.listen(0,'127.0.0.1',resolve);
  });
}

function basename(path){return path.split(/[\\/]/).at(-1);}

async function ingest(page,plan){
  for(const source of plan.sources){
    await page.locator('#report').setInputFiles({name:basename(source.path),mimeType:'application/octet-stream',buffer:await inputBytes(source)});
    const {receipt,state,indexState}=await page.evaluate(({venue,cutoff})=>window.historyBenchmark.ingest(venue,cutoff),{
      venue:source.provider,cutoff:source.date,
    });
    const counts={received:receipt.received,eligible:receipt.accepted,invalid:receipt.invalid,excluded:receipt.excluded,duplicates:receipt.duplicates};
    confirm(state==='SAVED'&&indexState==='INDEXED'&&receipt.venue===source.provider&&receipt.date===source.date&&
      receipt.archiveDigest===source.original_sha256&&receipt.archiveBytes===source.original_bytes&&
      receipt.digest===source.decoded_sha256&&receipt.decodedBytes===source.decoded_bytes&&
      Object.keys(counts).every(name=>counts[name]===source.counts[name]),'ADMITTED_RECEIPT_DIFFERS_FROM_ORACLE');
  }
  await assertIndex(page,plan.sources.length);
}

async function assertIndex(page,total){
  const status=await page.evaluate(()=>window.historyBenchmark.status());
  confirm(status.available&&status.total===total&&status.ready===total&&!status.warning,'INDEX_ARM_UNQUALIFIED');
}

async function sample(page,plan,arm,temperature){
  await page.evaluate(spec=>window.historyBenchmark.configure(spec),{arm,temperature,identity:plan.identity,from:plan.from,to:plan.to});
  const started=performance.now();
  await page.locator('#run').click();
  const clickActionMs=performance.now()-started;
  const result=await page.evaluate(()=>window.historyBenchmark.result());
  const clickToResultMs=performance.now()-started;
  confirm(result.rows===plan.expected_rows&&result.projectionDigest===plan.private_projection_digest,'HISTORY_VALUES_DIFFER_FROM_ORACLE');
  return {...result,clickActionMs,clickToResultMs};
}

function summary(values){
  const usable=values.filter(Number.isFinite).sort((a,b)=>a-b),n=usable.length;
  if(!n)return {n:0,median:null,p95:null};
  const middle=(n-1)/2;
  return {n,median:(usable[Math.floor(middle)]+usable[Math.ceil(middle)])/2,p95:usable[Math.ceil(n*.95)-1]};
}

function metrics(pairs){
  return Object.fromEntries(['cold','warm'].map(condition=>[condition,Object.fromEntries(['scan','indexed'].map(arm=>{
    const selected=pairs.filter(pair=>pair.condition===condition).map(pair=>pair[arm]);
    return [arm,Object.fromEntries(metricNames.map(name=>[name,summary(selected.map(row=>row[name]))]))];
  }))]));
}

export async function runMatchedHistory(plan,options={}){
  if(process.env.PWDEBUG&&process.env.PWDEBUG!=='0'||/(?:^|[ ,])(?:pw:|\*)/.test(process.env.DEBUG??'')){
    return notRun('LOCAL_BROWSER_DEBUG_MUST_BE_DISABLED');
  }
  const {chromium}=await import('playwright');
  const worker=await buildWorker();
  const pageScript=await readFile(new URL('history-page.js',HERE),'utf8');
  const server=localServer(worker,pageScript);
  const pairs=[];
  let browser;
  try{
    await listen(server);
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({headless:true,executablePath:options.executablePath,args:[
      '--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=127.0.0.1;localhost','--disable-background-networking','--disable-component-update',
    ]});
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900},timezoneId:'Asia/Kolkata'});
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      return url.origin===origin&&['/','/subject.js','/runner.js'].includes(url.pathname)&&!url.search&&route.request().method()==='GET'
        ?route.continue():route.abort('blockedbyclient');
    });
    if(context.routeWebSocket)await context.routeWebSocket('**/*',socket=>socket.close());
    const page=await context.newPage();
    page.setDefaultTimeout(30000);
    const start=performance.now();
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>!!window.historyBenchmark);
    const pageReadyMs=performance.now()-start;
    await ingest(page,plan);
    const pairCount=options.designedSmoke===true?2:REQUIRED_PAIRS;
    for(let index=0;index<pairCount;index++){
      const condition=index<pairCount/2?'cold':'warm';
      if(index===pairCount/2){
        await sample(page,plan,'indexed','warm');
        await sample(page,plan,'scan','warm');
      }
      const order=index%2===0?['scan','indexed']:['indexed','scan'];
      const first=await sample(page,plan,order[0],condition);
      const second=await sample(page,plan,order[1],condition);
      confirm(first.completeDigest===second.completeDigest,'MATCHED_HISTORY_RESULT_PARITY_FAILED');
      pairs.push({condition,[order[0]]:first,[order[1]]:second});
    }
    await assertIndex(page,plan.sources.length);
    return {status:'PASS',evidence_class:options.designedSmoke?'DESIGNED_CONTROL':plan.evidence_class, pairs_required:pairCount,
      pairs_completed:pairs.length, exact_parity_pairs:pairs.length, observation_count:plan.expected_rows,
      subject_bundle_sha256:sha(worker), manifest_sha256:plan.manifest_sha256,
      sources:plan.sources.map(({id,date,original_sha256,decoded_sha256})=>({id,date,original_sha256,decoded_sha256})),
      environment:{browser:browser.version(),platform:process.platform,architecture:process.arch,node:process.version,
        viewport:'1440x900',timezone:'Asia/Kolkata',throttling:'NONE',pageReadyMs},
      measurement:{cold:'Fresh query worker and database reopen per arm. OS and browser disk caches are uncontrolled.',
        warm:'Worker reused per arm after one priming query, excluded from samples.',
        projection:'Exact listing and dates, measured in the browser around the production history store and a local result indicator.',
        click:'Automation action and completion times include Playwright overhead.'},
      metrics:metrics(pairs)};
  }catch(error){
    const code=/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'LOCAL_BROWSER_OR_RUNNER_FAILED';
    return {status:'FAIL',reason:code,pairs_required:options.designedSmoke?2:REQUIRED_PAIRS,pairs_completed:pairs.length};
  }finally{
    await browser?.close().catch(()=>{});
    if(server.listening){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  }
}

async function main(){
  try{
    const {values}=parseArgs({options:{manifest:{type:'string'},python:{type:'string'},'chromium-executable':{type:'string'}}});
    const plan=preflight(values.python??'python',values.manifest??fileURLToPath(new URL('unavailable-plan.json',HERE)));
    const result=plan.status==='READY'?await runMatchedHistory(plan,{executablePath:values['chromium-executable']}):plan;
    console.log(JSON.stringify(result,null,2));
    if(result.status==='FAIL')process.exitCode=1;
  }catch(error){
    const code=/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'LOCAL_BENCHMARK_SETUP_FAILED';
    const result=code==='LOCAL_PYTHON_UNAVAILABLE'?notRun(code):{status:'FAIL',reason:code,pairs_required:REQUIRED_PAIRS,pairs_completed:0};
    console.log(JSON.stringify(result,null,2));
    if(result.status==='FAIL')process.exitCode=1;
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
