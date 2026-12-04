import {JSDOM,VirtualConsole} from 'jsdom';
import {link,classify,time} from './core.mjs';
import {structuredSource,documentText} from './adapters.mjs';
const MAX_BYTES=12_000_000;
const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
const dom=(html,xml=false)=>new JSDOM(html,{contentType:xml?'text/xml':'text/html',virtualConsole:new VirtualConsole()});
const allowed=(url,hosts)=>{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&hosts.some(h=>u.hostname===h||u.hostname.endsWith('.'+h));};
export function reader(fetchImpl=fetch){
 const cache=new Map();
 return (url,hosts=[new URL(url).hostname])=>{
  const key=url+'|'+hosts.join(',');
  if(!cache.has(key))cache.set(key,(async()=>{
   let target=url;const signal=AbortSignal.timeout(15000);
   for(let i=0;i<4;i++){
    if(!allowed(target,hosts))throw Error('redirect outside configured source');
    const r=await fetchImpl(target,{signal,redirect:'manual',headers:{'User-Agent':'NWv7-Civic/1.0 (public notices)','Accept':'text/html, application/rss+xml, application/atom+xml, application/xml, text/xml, application/pdf, image/*'}});
    if(r.status>=300&&r.status<400){const loc=r.headers.get('location');await r.body?.cancel();if(!loc)throw Error('missing redirect');target=new URL(loc,target).href;continue;}
    if(!r.ok){await r.body?.cancel();throw Error('HTTP '+r.status);}
    if(Number(r.headers.get('content-length'))>MAX_BYTES){await r.body?.cancel();throw Error('response too large');}
    const chunks=[];let size=0;const stream=r.body.getReader();try{while(true){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){await stream.cancel();throw Error('response too large');}chunks.push(value);}}finally{stream.releaseLock();}
    const bytes=Buffer.concat(chunks);return {text:bytes.toString('utf8'),bytes,url:target};
   }
   throw Error('redirect limit');
  })());
  return cache.get(key);
 };
}
function strip(html){const d=dom(html);try{return clean(d.window.document.body.textContent);}finally{d.window.close();}}
function absolute(raw,base){try{return link(new URL(raw,base).href);}catch{return null;}}
export function parseFeed(xml,source,now){
 // A few public RSS publishers omit a declared namespace. Repair known RSS
 // namespace declarations without treating arbitrary malformed HTML as a feed.
 let d;
 try{d=dom(xml,true);}catch(error){
  if(!/unbound namespace prefix/i.test(String(error)))throw error;
  const prefixes={atom:'http://www.w3.org/2005/Atom',dc:'http://purl.org/dc/elements/1.1/',content:'http://purl.org/rss/1.0/modules/content/',media:'http://search.yahoo.com/mrss/'};
  const repaired=xml.replace(/<rss\b[^>]*>/i,root=>root.slice(0,-1)+Object.entries(prefixes).filter(([p])=>new RegExp('(?:^|\\s)xmlns:'+p+'\\s*=').test(root)===false&&new RegExp('<'+p+':','i').test(xml)).map(([p,u])=>' xmlns:'+p+'="'+u+'"').join('')+'>');
  d=dom(repaired,true);
 }
 try{
  return [...d.window.document.querySelectorAll('item,entry')].slice(0,100).map(el=>{
   const get=(...names)=>{for(const n of names){const x=el.getElementsByTagName(n)[0];if(x)return x.textContent;}return '';};
   const url=absolute(el.querySelector('link[href]')?.getAttribute('href')||get('link'),source.url);
   const title=clean(get('title')), pub=time(get('pubDate','published','updated','dc:date'));
   return {title,body:strip(get('description','summary','content:encoded')),url,publishedAt:pub,firstSeenAt:now,source:clean(get('source'))||source.name||source.id,sourceId:source.id,scope:source.scope};
  }).filter(x=>x.title&&x.url);
 }finally{d.window.close();}
}
export function parseArticle(html,url,source,now,fallback={}){
 const d=dom(html);try{
  const doc=d.window.document,meta=n=>doc.querySelector('meta[property="'+n+'"],meta[name="'+n+'"]')?.content;
  let headline=meta('og:title')||doc.querySelector('h1')?.textContent||fallback.title;
  let publishedAt=time(meta('article:published_time'))||time(doc.querySelector('time[datetime]')?.getAttribute('datetime'))||time(fallback.publishedAt);
  for(const script of doc.querySelectorAll('script[type="application/ld+json"]'))try{
   const walk=v=>{if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object'){if(/Article|NewsArticle|BlogPosting/.test(String(v['@type']))){headline=v.headline||headline;publishedAt=time(v.datePublished)||publishedAt;}if(v['@graph'])walk(v['@graph']);}};walk(JSON.parse(script.textContent));
  }catch{}
  const region=doc.querySelector('[itemprop="articleBody"], article, main')||doc.querySelector('.article-body,.article-content,.story-content,.news-content');
  const paragraphs=region?[...region.querySelectorAll('p,li')]:[];
  if(!publishedAt){
   const dateText=clean(doc.querySelector('time,.article-date,.publish-date,.published-date')?.textContent);
   publishedAt=time(dateText)||null;
  }
  const body=clean(paragraphs.map(p=>p.textContent).join(' ')).slice(0,20000)||fallback.body||'';
  return {...fallback,title:clean(headline),body,url,publishedAt,firstSeenAt:fallback.firstSeenAt||now,source:fallback.source||source.name||source.id,sourceId:source.id,scope:source.scope};
 }finally{d.window.close();}
}
export function listingLinks(html,source){
 const d=dom(html), seen=new Set();try{
  const pattern=new RegExp(source.linkPattern||'.*','i'),hosts=[new URL(source.url).hostname.replace(/^www\./,'')],out=[];
  for(const a of d.window.document.querySelectorAll('a[href]')){
   const url=absolute(a.getAttribute('href'),source.url),label=clean(a.textContent),title=label.length<12?clean(a.closest('tr,li,article')?.textContent||label):label;
   const document=/\.(?:pdf|png|jpe?g|webp)$/i.test(new URL(url||source.url).pathname);
   if(!url||seen.has(url)||!allowed(url,hosts)||!pattern.test(new URL(url).pathname)||!title||(!classify(title).length&&!(source.includeDocuments&&document))||(document&&!source.includeDocuments))continue;
   seen.add(url);out.push({url,title});
   if(out.length>=12)break;
  }return out;
 }finally{d.window.close();}
}
export function discoverySources(city){
 const scope=[city.name,...city.aliases.filter(a=>/[^\x00-\x7f]/.test(a)).slice(0,2)].map(x=>'"'+x+'"').join(' OR ');
 return Object.entries(city.queries).flatMap(([lang,queries])=>queries.map((query,i)=>{
  const params=new URLSearchParams({q:'('+scope+') ('+query+') when:7d',hl:lang,gl:city.country,ceid:city.country+':'+lang});
  return {id:'discovery-'+lang+'-'+i,mode:'rss',url:'https://news.google.com/rss/search?'+params};
 }));
}
export async function collect(source,read,now,browser){
 if(source.mode==='structured')return structuredSource(source,now);
 const host=new URL(source.url).hostname.replace(/^www\./,'');
 let page;
 try{page=await read(source.url,[host]);}catch(error){if(!source.browserFallback||!browser)throw error;page=await browser.read(source.url,[host]);}
 if(source.mode==='rss')return parseFeed(page.text,source,now);
 if(source.mode==='listing'){
  let links=listingLinks(page.text,source);
  if(!links.length&&source.browserFallback&&browser){try{page=await browser.read(source.url,[host]);links=listingLinks(page.text,source);}catch{}}
  const rows=await mapLimit(links,3,async item=>{
   const fallback={...item,source:source.name||source.id,sourceId:source.id,firstSeenAt:now,scope:source.scope};
   try{
    const detail=await read(item.url,[host]);
    const pathname=new URL(detail.url).pathname;
    if(/\.(?:pdf|png|jpe?g|webp)$/i.test(pathname)){
     const mode=/\.pdf$/i.test(pathname)?'pdf':'image';
     const body=await documentText(detail.bytes,mode,source.ocrLanguage||'eng');
     return {...fallback,body,url:detail.url};
    }
    return parseArticle(detail.text,detail.url,source,now,fallback);
   }catch{return fallback;}
  });
  return rows.filter(r=>r.status==='fulfilled').map(r=>r.value);
 }
 throw Error('unknown source mode: '+source.mode);
}
export async function mapLimit(items,limit,fn){
 const out=new Array(items.length);let next=0;
 await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const i=next++;try{out[i]={status:'fulfilled',value:await fn(items[i])};}catch(error){out[i]={status:'rejected',reason:error};}}}));return out;
}
