import {liveConfiguration,livePlan} from './liveSections.mjs';
import {requestBudget,registeredFeedFetch} from './requestBudget.mjs';
// Only selected registry IDs; never arbitrary URLs. Stream bytes without XML
// parsing, hashing or aggregation. Both sides enforce response size.
export async function streamFeed(env,id,origin,scope=null){
 const config=liveConfiguration(env),{selected}=livePlan(env,scope);
 const lane=selected.find(row=>row.laneId===id);
 if(!lane)return new Response('unknown registered feed',{status:404});
 const hosts=new Set(selected.map(row=>new URL(row.feedUrl).hostname.replace(/^www\./,'')));
 const budget=requestBudget(Math.min(config.maxSubrequests,config.maxRedirects+1));
 const receiptHeaders=()=>({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Feed-Subrequests':String(budget.used),...(origin?{'Access-Control-Allow-Origin':origin,'Access-Control-Expose-Headers':'X-Feed-Subrequests','Vary':'Origin'}:{})});
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),config.timeoutMs);
 try{
  const response=await registeredFeedFetch(budget,hosts,config.maxRedirects)(lane.feedUrl,{signal:controller.signal,headers:{Accept:'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9','Accept-Language':'en-IN,en;q=0.9','User-Agent':'Mozilla/5.0 (compatible; NewsWeatherSectionsShadow/1.0)'}});
  if(!response.ok||!response.body||Number(response.headers.get('content-length')||0)>config.maxBytes){clearTimeout(timer);await response.body?.cancel();return new Response('feed unavailable or oversized',{status:502,headers:receiptHeaders()});}
  const reader=response.body.getReader();let bytes=0;
  const body=new ReadableStream({
   async pull(out){try{const row=await reader.read();if(row.done){clearTimeout(timer);out.close();return;}bytes+=row.value.byteLength;
    if(bytes>config.maxBytes){clearTimeout(timer);await reader.cancel();out.error(Error('feed_body_too_large'));return;}out.enqueue(row.value);
   }catch(error){clearTimeout(timer);out.error(error);}},
   async cancel(reason){clearTimeout(timer);controller.abort();await reader.cancel(reason);}
  });
  return new Response(body,{headers:{'Content-Type':'application/xml',...receiptHeaders()}});
 }catch{clearTimeout(timer);controller.abort();return new Response('feed unavailable',{status:502,headers:receiptHeaders()});}
}
