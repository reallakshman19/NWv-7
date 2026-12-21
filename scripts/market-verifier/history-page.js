// Dedicated, loopback-only benchmark page. No rows are displayed or exported.
const liveWorkers=new Map(),fileInput=document.querySelector('#report'),output=document.querySelector('#result');
const button=document.querySelector('#run');
const encoder=new TextEncoder();
let configured=null,pending=null,longTasks=0;
const observer=PerformanceObserver.supportedEntryTypes.includes('longtask')?new PerformanceObserver(list=>{longTasks+=list.getEntries().length;}):null;
observer?.observe({type:'longtask',buffered:false});

function request(worker,data){
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{
      worker.terminate();reject(new Error('BENCHMARK_WORKER_TIMED_OUT'));
    },120000);
    worker.onmessage=({data:message})=>{
      clearTimeout(timeout);
      if(message.ok)resolve(message.result);else reject(new Error(message.error));
    };
    worker.onerror=()=>{
      clearTimeout(timeout);reject(new Error('BENCHMARK_WORKER_FAILED'));
    };
    worker.postMessage(data);
  });
}

function newWorker(){return new Worker('/subject.js',{type:'module'});}
async function sha(value){
  const bytes=await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}

function decimalString(value){
  if(value===null)return null;
  if(!Number.isFinite(value)||value<0)throw new Error('BENCHMARK_UNEXPECTED_NUMERIC_FIELD');
  const [mantissa,exponent]=String(value).split('e');
  if(exponent===undefined)return mantissa;
  const [integer,fraction='']=mantissa.split('.');
  const digits=integer+fraction,offset=integer.length+Number(exponent);
  if(offset<=0)return '0.'+'0'.repeat(-offset)+digits;
  if(offset>=digits.length)return digits+'0'.repeat(offset-digits.length);
  return digits.slice(0,offset)+'.'+digits.slice(offset);
}

function project(series,identity,from,to){
  const key=identity.venue+':'+identity.code;
  const listing=series.find(item=>item.key===key&&item.series===identity.series&&item.securityId===identity.security_id&&item.isin===identity.isin);
  return (listing?.bars??[]).filter(row=>row.date>=from&&row.date<=to).map(row=>[
    row.date,row.key,row.series,row.securityId,row.isin,row.sourceRow,
    ...['open','high','low','close','previousClose','volume'].map(field=>decimalString(row[field]))
  ]);
}

async function measure({arm,temperature,identity,from,to}){
  const start=performance.now();
  let worker=temperature==='warm'?liveWorkers.get(arm):null;
  if(!worker){worker=newWorker();if(temperature==='warm')liveWorkers.set(arm,worker);}
  const beforeTasks=longTasks+(observer?.takeRecords().length??0);
  longTasks=beforeTasks;
  const dispatch=performance.now();
  try{
    const {workerMs,series}=await request(worker,{kind:'query',arm,key:identity.venue+':'+identity.code});
    const reply=performance.now();
    const rows=project(series,identity,from,to);
    output.textContent=rows.length+' observations ready';
    const ready=performance.now();
    const [completeDigest,projectionDigest]=await Promise.all([sha(series),sha(rows)]);
    longTasks+=observer?.takeRecords().length??0;
    return {workerMs,eventToReplyMs:reply-start,replyToDomMs:ready-reply,dispatchToReplyMs:reply-dispatch,
      longTasks:observer?longTasks-beforeTasks:null,completeDigest,projectionDigest,rows:rows.length};
  }finally{if(temperature==='cold')worker.terminate();}
}

button.addEventListener('click',()=>{
  if(configured){
    output.textContent='Checking history…';
    pending=measure(configured).then(result=>({result}),error=>({error:error.message}));
  }
});

window.historyBenchmark={
  configure(spec){configured=spec;pending=null;},
  async result(){
    if(!pending)throw new Error('BENCHMARK_RUN_WAS_NOT_STARTED');
    const {result,error}=await pending;
    if(error)throw new Error(error);
    return result;
  },
  async ingest(venue,cutoff){
    const worker=newWorker();
    try{return await request(worker,{kind:'ingest',file:fileInput.files[0],venue,cutoff});}
    finally{worker.terminate();fileInput.value='';}
  },
  async status(){
    const worker=newWorker();
    try{return await request(worker,{kind:'status'});}
    finally{worker.terminate();}
  }
};
