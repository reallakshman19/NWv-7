import {createHash} from 'node:crypto';
import {classify,normalize,time,link,headlineKey} from './core.mjs';
import {lifecycleIntent} from './lifecycle.mjs';
import {parseArticle,mapLimit} from './acquisition.mjs';
const HOUR=3600000;
const IMPACTS=/\b(?:marathon|triathlon|ironman|cycling|race|rally|procession|festival|concert|parade|exhibition|match|championship|tournament|construction|maintenance|cyclone|storm|summit|conference|fair)\b|ماراثون|سباق|مهرجان|موكب|மாரத்தான்|ஊர்வலம்|திருவிழா/iu;
export function eventSources(city,events,now){
 return events.filter(e=>e.city===city.name&&time(e.eventStartAt)&&e.eventStartAt>=now-HOUR&&e.eventStartAt<=now+7*24*HOUR&&IMPACTS.test(e.title+' '+(e.summary||'')))
 .sort((a,b)=>a.eventStartAt-b.eventStartAt).slice(0,4).map(event=>{
  const title=String(event.title||'').replace(/["()]/g,' ').replace(/^(?:experience|discover|visit)\s+\S+\s+/i,'').trim().slice(0,110);
  const params=new URLSearchParams({q:'"'+city.name+'" "'+title+'" (traffic OR closure OR diversion OR restriction OR parking OR advisory OR disruption) when:7d',hl:'en',gl:city.country,ceid:city.country+':en'});
  return {id:'event-'+createHash('sha256').update(String(event.id||title)).digest('hex').slice(0,12),mode:'rss',url:'https://news.google.com/rss/search?'+params,refreshMinutes:30,eventId:event.id};
 });
}
function hostOf(url){try{return new URL(url).hostname.replace(/^www\./,'');}catch{return '';}}
function keyOf(title){return normalize(title).replace(/[^\p{L}\p{N}]+/gu,' ').trim();}
export function joinDocuments(docs,city,observe){
 const note=(row,reason,target)=>{try{observe?.(row,reason,target);}catch{/* advisory */}};
 const groups=new Map(),result=[];
 for(const raw of docs){
  const url=link(raw.url||raw.link);if(!url||!raw.title){note(raw,'missing_title_or_url',null);continue;}
  const row={...raw,url},group=headlineKey(row.title,row.source)+'|'+String(row.source||'').toLowerCase();
  const published=time(row.publishedAt)||time(row.firstSeenAt);
  // Same-publisher RSS/direct mirrors may be paired; repeated headlines
  // published on later days are not one notice.
  const priorKey=[...groups.keys()].find(k=>{
   const candidate=groups.get(k);
   const earlier=time(candidate.publishedAt)||time(candidate.firstSeenAt);
   return candidate.group===group&&(candidate.url===url||published&&earlier&&Math.abs(published-earlier)<6*HOUR);
  });
  const key=priorKey||url+'|'+group;
  row.group=group;
  if(row.structured||row.occurrenceId){result.push(row);note(raw,'structured_document',row);continue;}
  const old=groups.get(key);
  if(!old){groups.set(key,row);note(raw,'document_accepted',row);continue;}
  const direct=x=>hostOf(x.url)!=='news.google.com';
  const preferred=direct(row)&&!direct(old)?row:direct(old)&&!direct(row)?old:String(row.body||row.summary||'').length>String(old.body||old.summary||'').length?row:old;
  const other=preferred===row?old:row;
  note(raw,'same_publisher_join',preferred);
  groups.set(key,{...other,...preferred,publishedAt:preferred.publishedAt||other.publishedAt,revisionAt:preferred.revisionAt||other.revisionAt,firstSeenAt:Math.min(time(preferred.firstSeenAt)||Infinity,time(other.firstSeenAt)||Infinity)===Infinity?null:Math.min(time(preferred.firstSeenAt)||Infinity,time(other.firstSeenAt)||Infinity),body:[preferred.body||preferred.summary||'',other.body||other.summary||''].sort((a,b)=>b.length-a.length)[0]});
 }
 return [...result,...groups.values()];
}
export function articleCandidates(url,city){
 const result=[url];
 let u;try{u=new URL(url);}catch{return [];}
 for(const rule of city.articleVariants||[]){
  if(hostOf(url)!==rule.domain&&!hostOf(url).endsWith('.'+rule.domain))continue;
  const next=new URL(url);
  if(rule.host)next.hostname=rule.host;
  if(rule.pathPattern){const rx=new RegExp(rule.pathPattern);if(!rx.test(u.pathname))continue;next.pathname=u.pathname.replace(rx,rule.pathTemplate);}
  if(!result.includes(next.href))result.push(next.href);
 }
 return result;
}
export async function enrichDocuments(docs,city,read,now,observe){
 const hosts=city.publisherDomains||[];
 const candidates=docs.filter(d=>!d.structured&&(classify(d.title,d.body||d.summary).length||lifecycleIntent(normalize(d.title)))&&(String(d.body||d.summary||'').length<1800||d.sourceId==='observer'||d.source==='Oman Observer')&&hosts.some(h=>hostOf(d.url)===h||hostOf(d.url).endsWith('.'+h))).sort((a,b)=>(time(b.publishedAt)||0)-(time(a.publishedAt)||0)).slice(0,24);
 const enriched=new Map();
 const jobs=await mapLimit(candidates,4,async d=>{
  const articles=[];
  for(const url of articleCandidates(d.url,city)){
   try{
    const page=await read(url,hosts);
    const article=parseArticle(page.text,page.url,{id:d.sourceId||d.source,scope:d.scope,timezone:city.timezone},now,d);
    const a=headlineKey(article.title,article.source),b=headlineKey(d.title,d.source);
    if(a&&b&&(a===b||a.includes(b)||b.includes(a)||time(article.revisionAt)>time(d.publishedAt)&&classify(article.title,article.body).length&&lifecycleIntent(normalize(article.title))))articles.push(article);
   }catch{/* Other configured publisher variants remain available. */}
  }
  const score=x=>Math.min(String(x.body||'').length,5000)+((String(x.body||'').match(/\b\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)\b/gi)||[]).length*200);
  const article=articles.sort((a,b)=>score(b)-score(a))[0];
  if(!article)return d;
  const revised=time(article.revisionAt)>Math.max(time(d.publishedAt)||0,time(d.revisionAt)||0);
  if(!revised&&score(article)<=score(d))return d;
  return {...d,...article,documentUrl:d.documentUrl||d.url,title:revised?article.title:d.title,publishedAt:d.publishedAt||article.publishedAt,source:d.source||article.source};
 });
 for(let i=0;i<jobs.length;i++)if(jobs[i].status==='fulfilled')enriched.set(candidates[i].url,jobs[i].value);
 return docs.map(d=>{const next=enriched.get(d.url)||d;if(next!==d)try{observe?.(d,next);}catch{/* advisory */}return next;});
}
export function sourceIntervalMinutes(source,previous){
 const normal=Math.max(30,source.refreshMinutes|| (source.mode==='structured'?30:source.mode==='listing'?120:60));
 const failures=previous.failures||0;
 // Try alternate paths on every cycle; cap a failed individual source's backoff.
 const minutes=previous.state==='unavailable'?Math.min(120,30*Math.pow(2,Math.min(2,Math.max(0,failures-1)))):normal;
 return minutes;
}
export function sourceDue(source,previous,now){
 return !previous?.checkedAt||now-previous.checkedAt>=sourceIntervalMinutes(source,previous)*60000;
}
export function sourceResult(previous,result,now){
 if(result.status==='fulfilled'){
  const count=result.value.length;
  return {state:count?'available':'empty',documents:count,checkedAt:now,lastSuccessAt:now,failures:0};
 }
 return {state:'unavailable',documents:0,checkedAt:now,lastSuccessAt:previous?.lastSuccessAt||null,failures:(previous?.failures||0)+1,message:String(result.reason?.message||result.reason).slice(0,160)};
}
