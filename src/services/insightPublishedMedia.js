import {articleImageCandidates,mediaResponseRank} from '../features/home/articlePresentation.js';

// An exact direct article URL identifies the same publisher page. Never use
// fuzzy headlines, Google News wrappers, or photos of a related occurrence.
export function directArticleMediaKey(value){
 try{
  const url=new URL(value);
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.hostname==='news.google.com')return '';
  url.hash='';return url.href;
 }catch{return '';}
}
export function indexPublishedInsightMedia(snapshot,now=Date.now()){
 const index=new Map();
 for(const rows of Object.values(snapshot?.sections||{})){
  if(!Array.isArray(rows))continue;
  for(const row of rows){
   const link=directArticleMediaKey(row?.url||row?.link);
   const credit=String(row?.source||row?.publisher||'').trim();
   if(!link||!credit||index.has(link)||/^(withdrawn|removed|expired|retracted)$/i.test(String(row.status||'')))continue;
   const images=articleImageCandidates(row,now).filter(url=>mediaResponseRank(row,url,now)!==2);
   if(images.length)index.set(link,{imageUrl:images[0],imageAlternatives:images.slice(1),imageObservations:row.imageObservations,imageWidth:row.imageWidth,imageHeight:row.imageHeight,imagePublisher:credit,imageSource:'same_article_publication',imageArticleUrl:link});
  }
 }
 return index;
}
export function withPublishedInsightMedia(row,index,now=Date.now()){
 if(!row||row.hidden||articleImageCandidates(row,now).some(url=>mediaResponseRank(row,url,now)!==2))return row;
 const key=directArticleMediaKey(row.originalReportUrl||row.url);
 const media=key&&index?.get(key);
 return media?{...row,...media,image:null,thumbnail:null}:row;
}
