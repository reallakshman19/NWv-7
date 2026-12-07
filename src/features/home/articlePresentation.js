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
export function articleImageCandidates(row){
  const alternatives=Array.isArray(row?.imageAlternatives)?row.imageAlternatives:[];
  const supplied=[...new Set([row?.imageUrl,row?.image,row?.thumbnail?.url,row?.thumbnail,...alternatives].map(safeImageUrl).filter(Boolean))];
  const candidates=[...new Set([...supplied,...supplied.map(uncroppedPublisherImage).filter(Boolean)])];
  const observed=new Map((Array.isArray(row?.imageObservations)?row.imageObservations:[]).filter(x=>x&&typeof x.url==='string').map(x=>[x.url,x.state]));
  const rank=url=>observed.get(url)==='image_response'?0:['non_image','missing','restricted'].includes(observed.get(url))?2:1;
  return candidates.sort((a,b)=>rank(a)-rank(b)).slice(0,3);
}
export function publisherExcerpt(row,maxLength=1000){
  const title=sanitizeHtmlText(row?.title||row?.headline).toLowerCase();
  const choices=[row?.summary,row?.description].map(x=>sanitizeHtmlText(x)).filter(x=>x&&x.toLowerCase()!==title);
  const summary=choices.sort((a,b)=>b.length-a.length)[0]||'';
  if(!summary||/^(?:file (?:photo|image)|(?:a )?still from|photo:|image:|picture:|representational image)\b/i.test(summary)&&summary.length<100)return '';
  return sanitizeHtmlText(summary,{maxLength});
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
  const title=sanitizeHtmlText(row?.title||row?.headline)||'Untitled report';
  const summary=publisherExcerpt(row,maxLength);
  const time=Number.isFinite(row?.publishedAt)&&row.publishedAt>0?new Date(row.publishedAt).toLocaleString():'Publication time unknown';
  return {...row,...(!images?{image:null,thumbnail:null}:{}),title,summary:summary===title?'':summary,source:sanitizeHtmlText(row?.source||''),link:canonicalNewsUrl(row?.link),imageUrl:images?articleImageCandidates(row)[0]||'':'',imageAlternatives:images?articleImageCandidates(row).slice(1):[],time};
}
export const SECTION_LABELS={world:'World',india:'India',chennai:'Chennai',trichy:'Trichy',local:'Local',business:'Business',technology:'Technology',entertainment:'Entertainment',sports:'Sports',social:'Social'};
export function sectionLabel(section){return SECTION_LABELS[section]||sanitizeHtmlText(section)||'News';}
