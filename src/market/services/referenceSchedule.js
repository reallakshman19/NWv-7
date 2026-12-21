// Foreground, browser-tab-scoped refresh. No deployment workflow dependency.
export function createReferenceSchedule({refresh,clock=Date.now,random=Math.random,schedule=setTimeout,cancel=clearTimeout,onUpdate=()=>{}}){
  let running=false,config=null,timer=null,inFlight=new Set(),epoch=0;
  const families=['funds','fx'],state={};
  function publish(){onUpdate({running,families:Object.fromEntries(families.map(f=>[f,{...state[f],busy:inFlight.has(f)}]))});}
  function arm(){
    if(timer!==null){cancel(timer);timer=null;}
    if(!running||!config.active())return;
    const dates=families.filter(f=>config[f]&&!inFlight.has(f)).map(f=>state[f].nextAt);
    if(dates.length)timer=schedule(tick,Math.max(0,Math.min(...dates)-clock()));
  }
  async function attempt(f,token){
    inFlight.add(f);state[f].lastAttempt=clock();publish();
    let result,error;
    try{result=await refresh({includeFunds:f==='funds',includeFx:f==='fx'});}
    catch(e){error=e.message;}
    inFlight.delete(f);
    if(token!==epoch){publish();arm();return;}
    const current=state[f], rows=result?.rows??[];
    // Dated successful receipts are valid references; retained/unavailable or
    // missing rows represent degraded transport and adapt only this family.
    const degraded=Boolean(error||rows.some(r=>r.state==='RETAINED'||r.state==='UNAVAILABLE')||rows.length<(result?.expected??0));
    current.failures=degraded?current.failures+1:0;
    const backoff=Math.min(config.maxMs,config.baseMs*2**Math.min(20,Math.max(0,current.failures-config.threshold)));
    const delay=current.failures>=config.threshold?Math.max(config.intervalMs,backoff):config.intervalMs;
    current.nextAt=clock()+Math.round(Math.min(config.maxMs,delay*(1+config.jitter*random())));
    current.lastResult=result;current.error=error??null;current.degraded=degraded;
    publish();arm();
  }
  function tick(){
    timer=null;
    if(!running||!config.active())return;
    for(const f of families)if(config[f]&&!inFlight.has(f)&&state[f].nextAt<=clock())void attempt(f,epoch);
    arm();
  }
  return {
    start(options){
      if(!options.funds&&!options.fx)throw new Error('Select a reference family');
      if(!Number.isFinite(options.intervalMs)||options.intervalMs<60000||!Number.isFinite(options.baseMs)||options.baseMs<60000||
        !Number.isFinite(options.maxMs)||options.maxMs<Math.max(options.baseMs,options.intervalMs)||
        !Number.isInteger(options.threshold)||options.threshold<1||!Number.isFinite(options.jitter)||options.jitter<0||options.jitter>1)throw new Error('Check interval, backoff, failure threshold and jitter');
      epoch++;running=true;config=options;
      for(const f of families)state[f]={failures:0,nextAt:clock(),lastAttempt:null,lastResult:null};
      publish();arm();
    },
    stop(){epoch++;running=false;if(timer!==null){cancel(timer);timer=null;}publish();},
    wake(){arm();},
  };
}
