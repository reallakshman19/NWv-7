import {JSDOM,VirtualConsole} from 'jsdom';
import {link,classify,time,midnight} from './core.mjs';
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
    const r=await fetchImpl(target,{signal,redirect:'manual',headers:{'User-Agent':'NewsWeather-Civic/1.0 (public notices)','Accept':'text/html, application/rss+xml, application/atom+xml, application/xml, text/xml, application/pdf, image/*'}});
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
  const root=d.window.document.documentElement?.localName?.toLowerCase();
  if(!['rss','feed','rdf'].includes(root))throw Error('Unexpected civic feed format');
  return [...d.window.document.querySelectorAll('item,entry')].slice(0,100).map(el=>{
   const get=(...names)=>{for(const n of names){const x=el.getElementsByTagName(n)[0];if(x)return x.textContent;}return '';};
   const url=absolute(el.querySelector('link[href]')?.getAttribute('href')||get('link'),source.url);
   const title=clean(get('title')), pub=time(get('pubDate','published','updated','dc:date')),revisionAt=time(get('updated'));
   return {title,body:strip(get('description','summary','content:encoded')),url,publishedAt:pub,revisionAt,firstSeenAt:now,source:clean(get('source'))||source.name||source.id,sourceId:source.id,scope:source.scope};
  }).filter(x=>x.title&&x.url);
 }finally{d.window.close();}
}
function sourceHosts(source){return source.domains?.length?source.domains:[new URL(source.url).hostname.replace(/^www\./,'')];}
function publicationTime(value,timezone){
 const text=clean(value);if(!text)return null;
 // Explicit ISO offsets are always authoritative.
 if(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)&&/^\d{4}-\d{2}-\d{2}T/.test(text))return time(text);
 const m=text.match(/\b(\d{1,2})\/([a-z]+)\/(\d{4})\s+(\d{1,2}):(\d{2})(?:\s*(AM|PM))?/i);
 if(m&&timezone){
  const month='january february march april may june july august september october november december'.split(' ').findIndex(x=>x===m[2].toLowerCase()||x.slice(0,3)===m[2].toLowerCase())+1;
  let h=Number(m[4]);const minute=Number(m[5]);
  if(m[6]&&h<=12)h=h%12+(m[6].toUpperCase()==='PM'?12:0);
  if(month&&h<24&&minute<60){
   const key=[m[3],String(month).padStart(2,'0'),m[1].padStart(2,'0')].join('-'),base=midnight(key,timezone);
   if(base!=null)return base+h*3600000+minute*60000;
  }
 }
 // Do not turn an undated card or a time-only label into a publication timestamp.
 return /\b\d{4}\b/.test(text)?time(text):null;
}
export function parseArticle(html,url,source,now,fallback={}){
 const d=dom(html);try{
  const doc=d.window.document,meta=n=>doc.querySelector('meta[property="'+n+'"],meta[name="'+n+'"]')?.content;
  let structuredBody='';
  let headline=meta('og:title')||doc.querySelector('h1')?.textContent||fallback.title;
  let revisionAt=time(meta('article:modified_time'))||time(doc.querySelector('time[itemprop=dateModified]')?.getAttribute('datetime'))||time(fallback.revisionAt);
  let publishedAt=time(meta('article:published_time'))||time(doc.querySelector('time[datetime]')?.getAttribute('datetime'))||time(fallback.publishedAt);
  for(const script of doc.querySelectorAll('script[type="application/ld+json"]'))try{
   const walk=v=>{if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object'){if(/Article|NewsArticle|BlogPosting/.test(String(v['@type']))){headline=v.headline||headline;publishedAt=time(v.datePublished)||publishedAt;revisionAt=time(v.dateModified)||revisionAt;if(typeof v.articleBody==='string'&&v.articleBody.length>structuredBody.length)structuredBody=v.articleBody;}if(v['@graph'])walk(v['@graph']);}};walk(JSON.parse(script.textContent));
  }catch{}
  const selectors=['[itemprop="articleBody"]','.article-body','.article-content','.articlebody','.article-details','.story-content','.news-content','.news-details','.entry-content','.post-content','.story-body','article','main'];
  const candidates=selectors.flatMap(sel=>[...doc.querySelectorAll(sel)].slice(0,3)).map(region=>{
   const copy=region.cloneNode(true);
   copy.querySelectorAll('nav,aside,footer,header,script,style,form,.related,.related-news,.latest-news,.advertisement,.social-share').forEach(x=>x.remove());
   const blocks=[...copy.querySelectorAll('p,li,td,h2,h3,h4')].map(el=>clean(el.textContent)).filter(Boolean);
   return blocks.join('\n')||clean(copy.textContent);
  });
  if(structuredBody)candidates.push(structuredBody);
  const bodyScore=t=>Math.min(t.length,8000)+((t.match(/\b\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)\b/gi)||[]).length*150);
  const articleText=candidates.filter(x=>x.trim().length>0).sort((x,y)=>bodyScore(y)-bodyScore(x))[0];
  if(!publishedAt){
   const candidates=[...doc.querySelectorAll('time,.article-date,.publish-date,.published-date,.post-date,.news-date')].slice(0,8).map(el=>el.textContent);
   if(source.timezone){
    const h=doc.querySelector('h1');
    if(h?.parentElement)candidates.push(h.parentElement.textContent.slice(0,400));
   }
   publishedAt=candidates.map(t=>publicationTime(t,source.timezone)).find(Boolean)||null;
  }
  const body=(articleText||clean(meta('description')||meta('og:description'))||fallback.body||'').slice(0,20000);
  return {...fallback,title:clean(headline),body,url,publishedAt,revisionAt,firstSeenAt:fallback.firstSeenAt||now,source:fallback.source||source.name||source.id,sourceId:source.id,scope:source.scope};
 }finally{d.window.close();}
}
export function listingLinks(html,source){
 const d=dom(html), seen=new Set();try{
  const pattern=new RegExp(source.linkPattern||'.*','i'),hosts=sourceHosts(source),out=[];
  for(const a of d.window.document.querySelectorAll('a[href]')){
   const url=absolute(a.getAttribute('href'),source.url),label=clean(a.textContent),title=label.length<12?clean(a.closest('tr,li,article')?.textContent||label):label;
   const document=/\.(?:pdf|png|jpe?g|webp)$/i.test(new URL(url||source.url).pathname);
   if(!url||seen.has(url)||!allowed(url,hosts)||!pattern.test(new URL(url).pathname)||!title||(!classify(title).length&&!(source.includeDocuments&&document))||(document&&!source.includeDocuments))continue;
   const card=a.closest('article,li,tr,.news-item,.article-item,.story-card,.news-card')||a.parentElement;
   const dateElement=card?.querySelector('time,.article-date,.publish-date,.published-date,.post-date,.news-date,h3');
   const publishedAt=publicationTime(dateElement?.getAttribute('datetime')||dateElement?.textContent||card?.textContent.slice(0,200),source.timezone);
   const body=clean(card?.querySelector('p')?.textContent).slice(0,600);
   seen.add(url);out.push({url,title,publishedAt,body});
   if(out.length>=12)break;
  }
  if(source.embeddedListing==='quintype'&&out.length<12){
   // Public server-rendered index may hydrate links from structured story
   // data instead of emitting them as anchors. No private API or script runs.
   try{
    const payload=d.window.document.querySelector('script#static-page[type="application/json"]')?.textContent;
    const items=payload&&JSON.parse(payload)?.qt?.data?.collection?.items;
    if(Array.isArray(items))for(const item of items.slice(0,160)){
     const story=item?.story,title=clean(story?.headline);
     const url=absolute(story?.url||(story?.slug?'/'+story.slug:''),source.url);
     if(!url||seen.has(url)||!allowed(url,hosts)||!pattern.test(new URL(url).pathname)||!classify(title).length)continue;
     seen.add(url);
     out.push({url,title,publishedAt:time(story['first-published-at'])||time(story['published-at']),body:clean(story.subheadline).slice(0,600)});
     if(out.length>=12)break;
    }
   }catch{/* HTML index links remain usable. */}
  }
  return out;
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
 const hosts=sourceHosts(source);
 let page;
 try{page=await read(source.url,hosts);}catch(error){if(!source.browserFallback||!browser)throw error;page=await browser.read(source.url,hosts);}
 if(source.mode==='rss')return parseFeed(page.text,source,now);
 if(source.mode==='page'){
  const doc=parseArticle(page.text,page.url,source,now,{title:source.name});
  // Rolling service pages must not reuse a single undated URL as an event.
  // Split explicit dated headings into independent source records.
  const sections=String(doc.body||'').split(/(?=\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+\d{1,2}\s+[A-Za-z]+\s+20\d{2})/gi);
  return sections.filter(x=>classify(doc.title,x).length&&/\b20\d{2}\b/.test(x)).map(x=>({...doc,title:doc.title+' — '+x.split('\n')[0].slice(0,120),body:x,occurrenceId:source.id+'|'+x.split('\n')[0].slice(0,120)}));
 }
 if(source.mode==='listing'){
  let links=listingLinks(page.text,source);
  if(!links.length&&source.browserFallback&&browser){try{page=await browser.read(source.url,hosts);links=listingLinks(page.text,source);}catch{}}
  const rows=await mapLimit(links,3,async item=>{
   const fallback={...item,source:source.name||source.id,sourceId:source.id,firstSeenAt:now,scope:source.scope};
   try{
    let detail;try{detail=await read(item.url,hosts);}catch(error){if(!source.browserFallback||!browser||/\.(?:pdf|png|jpe?g|webp)$/i.test(new URL(item.url).pathname))throw error;detail=await browser.read(item.url,hosts);}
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
