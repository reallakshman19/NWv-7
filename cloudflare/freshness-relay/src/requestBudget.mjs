// Count actual outbound attempts, including redirects. No shared request I/O.
export function boundedInteger(value,min,max,label){
 const n=Number(value);
 if(value==null||String(value).trim()===''||!Number.isInteger(n)||n<min||n>max)throw Error('invalid_'+label);
 return n;
}
export function requestBudget(limit){
 let used=0;
 return {get used(){return used;},get remaining(){return limit-used;},
  async fetch(url,init){if(used>=limit)throw Error('subrequest_budget_exhausted');used++;return fetch(url,init);}};
}
export function registeredFeedFetch(budget,hosts,maxRedirects){
 const allowed=url=>url.protocol==='https:'&&!url.username&&!url.password&&(!url.port||url.port==='443')&&hosts.has(url.hostname.replace(/^www\./,''));
 return async(input,init)=>{
  let url=new URL(input);
  for(let redirects=0;;redirects++){
   if(!allowed(url))throw Error('feed_redirect_outside_registry');
   const response=await budget.fetch(url.href,{...init,redirect:'manual'});
   if(![301,302,303,307,308].includes(response.status))return response;
   const location=response.headers.get('location');await response.body?.cancel();
   if(!location||redirects>=maxRedirects)throw Error('feed_redirect_budget_exhausted');
   url=new URL(location,url);
  }
 };
}
