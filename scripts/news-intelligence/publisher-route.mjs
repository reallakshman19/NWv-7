// Publisher routing is transport evidence, never an occurrence vote.
// Both endpoints must be on the configured roster, HTTPS and the same
// publisher family. A redirect may not change resource path or query.
const dns=/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/u;
export function publisherFamily(host){return host.replace(/^www\./u,'');}
export function publicPublisherUrl(input,hosts,base){
 try {
  const u=new URL(input,base);
  if(u.protocol!=='https:'||u.username||u.password||u.port||!dns.test(u.hostname)||!hosts.has(u.hostname))return null;
  u.hash='';
  for(const key of [...u.searchParams.keys()])if(/^utm_[a-z]+$/iu.test(key))u.searchParams.delete(key);
  return u;
 }catch{return null;}
}
export function samePublisherResource(a,b){
 return Boolean(a&&b&&publisherFamily(a.hostname)===publisherFamily(b.hostname)&&
  a.pathname.replace(/\/$/u,'')===b.pathname.replace(/\/$/u,'')&&a.search===b.search);
}
export function publisherRedirect(from,location,hosts,visited){
 if(typeof location!=='string'||!location)return null;
 const next=publicPublisherUrl(location,hosts,from);
 return next&&samePublisherResource(from,next)&&!visited.has(next.href)?next:null;
}
export function validPublisherRoute(route,requested,hosts){
 if(!Array.isArray(route)||route.length<1||route.length>3||new Set(route).size!==route.length)return false;
 const origin=publicPublisherUrl(requested,hosts);
 if(!origin||route[0]!==origin.href)return false;
 return route.every(raw=>{const u=publicPublisherUrl(raw,hosts);return u?.href===raw&&samePublisherResource(origin,u);});
}
export function reportPublisherTarget(report,hosts){
 const feed=publicPublisherUrl(report?.url,hosts);
 const original=publicPublisherUrl(report?.originalUrl,hosts);
 return samePublisherResource(feed,original)?original:feed;
}
