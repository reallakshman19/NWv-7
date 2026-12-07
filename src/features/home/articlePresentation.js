import {canonicalNewsUrl} from '../../services/newsStoryIdentity.js';
import {sanitizeHtmlText} from '../../utils/htmlText.js';
// Validate media URLs without canonicalizing their path or signed query string.
export function safeImageUrl(value){
  if(typeof value!=='string'||!canonicalNewsUrl(value))return '';
  try{const url=new URL(value.trim());if(url.protocol!=='https:'||url.username||url.password||/favicon|spacer|tracking.pixel|transparent.gif|\/logo[./_-]/i.test(url.pathname))return '';return value.trim();}catch{return '';}
}
export function uncroppedPublisherImage(value){
  try{
    const url=new URL(value);
    if(!['c.ndtvimg.com','i.ndtvimg.com'].includes(url.hostname)||url.protocol!=='https:'||url.port||url.username||url.password||url.hash||!/[.](?:jpe?g|png|webp)$/i.test(url.pathname))return '';
    const entries=[...url.searchParams.entries()];
    if(entries.length!==1||entries[0][0]!=='im'||! /^(?:FeatureCrop|FaceCrop|FitAndFill),algorithm=dnn,width=\d{2,4},height=\d{2,4}$/.test(entries[0][1]))return '';
    url.search='';return url.href;
  }catch{return '';}
}
export function mediaResponseRank(row,url,now=Date.now()){
  const observed=(Array.isArray(row?.imageObservations)?row.imageObservations:[]).filter(x=>x?.url===url).sort((a,b)=>(b.checkedAt||0)-(a.checkedAt||0))[0];
  if(!observed)return 1;
  const ttl=observed.state==='image_response'?10800000:1800000;
  if(!Number.isFinite(observed.checkedAt)||observed.checkedAt>now||now-observed.checkedAt>=ttl)return 1;
  return observed.state==='image_response'?0:['non_image','missing','restricted'].includes(observed.state)?2:1;
}
export function articleImageCandidates(row,now=Date.now()){
  const alternatives=Array.isArray(row?.imageAlternatives)?row.imageAlternatives:[];
  const supplied=[...new Set([row?.imageUrl,row?.image,row?.thumbnail?.url,row?.thumbnail,...alternatives].map(safeImageUrl).filter(Boolean))];
  const candidates=[...new Set([...supplied,...supplied.map(uncroppedPublisherImage).filter(Boolean)])];
  const rank=url=>mediaResponseRank(row,url,now);
  return candidates.sort((a,b)=>rank(a)-rank(b)).slice(0,3);
}
// Keep only the derived text for live report objects; detect edited content
// by its actual fields. Never retain old publications in a global string map.
const textProjection=new WeakMap();
function projectText(row){
  const titleValue=row?.title||row?.headline,summaryValue=row?.summary,descriptionValue=row?.description;
  const cached=row&&typeof row==='object'?textProjection.get(row):null;
  if(cached&&cached.titleValue===titleValue&&cached.summaryValue===summaryValue&&cached.descriptionValue===descriptionValue)return cached;
  const title=sanitizeHtmlText(titleValue),lowerTitle=title.toLowerCase();
  const choices=[summaryValue,descriptionValue].map(x=>sanitizeHtmlText(x)).filter(x=>x&&x.toLowerCase()!==lowerTitle);
  const summary=choices.sort((a,b)=>b.length-a.length)[0]||'';
  const full=!summary||/^(?:file (?:photo|image)|(?:a )?still from|photo:|image:|picture:|representational image)\b/i.test(summary)&&summary.length<100?'':sanitizeHtmlText(summary);
  const value={titleValue,summaryValue,descriptionValue,title,full};
  if(row&&typeof row==='object')textProjection.set(row,value);
  return value;
}
export function publisherExcerpt(row,maxLength=1000){
  const {full}=projectText(row);
  return maxLength>0&&full.length>maxLength?full.slice(0,maxLength).trimEnd()+'…':full;
}
// Divide a genuine publisher excerpt without repeating or synthesizing text.
export function splitPublisherExcerpt(text,maxIntro=190){
  const value=String(text||'').trim();
  if(value.length<=maxIntro)return {intro:value,rest:''};
  const prefix=value.slice(0,maxIntro+1);
  const sentences=[...prefix.matchAll(/[.!?](?:[”"']?)(?=\s)/g)];
  const end=sentences.filter(m=>m.index>=65).at(-1);
  const cut=end?end.index+end[0].length:prefix.lastIndexOf(' ');
  const boundary=cut>0?cut:maxIntro;
  return {intro:value.slice(0,boundary).trim(),rest:value.slice(boundary).trim()};
}
export function presentArticle(row,images=true,maxLength=240){
  const title=projectText(row).title||'Untitled report';
  const summary=publisherExcerpt(row,maxLength),candidates=images?articleImageCandidates(row):[];
  const time=Number.isFinite(row?.publishedAt)&&row.publishedAt>0?new Date(row.publishedAt).toLocaleString():'Publication time unknown';
  return {...row,...(!images?{image:null,thumbnail:null}:{}),title,summary:summary===title?'':summary,source:sanitizeHtmlText(row?.source||''),link:canonicalNewsUrl(row?.link),imageUrl:candidates[0]||'',imageAlternatives:candidates.slice(1),time};
}
export const SECTION_LABELS={world:'World',india:'India',chennai:'Chennai',trichy:'Trichy',local:'Local',business:'Business',technology:'Technology',entertainment:'Entertainment',sports:'Sports',social:'Social'};
export function sectionLabel(section){return SECTION_LABELS[section]||sanitizeHtmlText(section)||'News';}
