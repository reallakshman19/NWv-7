import {canonicalNewsUrl} from '../../services/newsStoryIdentity.js';
import {sanitizeHtmlText} from '../../utils/htmlText.js';
// Validate media URLs without canonicalizing their path or signed query string.
export function safeImageUrl(value){
  if(typeof value!=='string'||!canonicalNewsUrl(value))return '';
  return value.trim();
}
export function presentArticle(row,images=true){
  const title=sanitizeHtmlText(row?.title||row?.headline)||'Untitled report';
  const summary=sanitizeHtmlText(row?.summary||row?.description||'',{maxLength:240});
  const time=Number.isFinite(row?.publishedAt)&&row.publishedAt>0?new Date(row.publishedAt).toLocaleString():'Publication time unknown';
  return {...row,title,summary:summary===title?'':summary,source:sanitizeHtmlText(row?.source||''),link:canonicalNewsUrl(row?.link),imageUrl:images?safeImageUrl(row?.imageUrl):'',time};
}
export const SECTION_LABELS={world:'World',india:'India',chennai:'Chennai',trichy:'Trichy',local:'Local',business:'Business',technology:'Technology',entertainment:'Entertainment',sports:'Sports',social:'Social'};
export function sectionLabel(section){return SECTION_LABELS[section]||sanitizeHtmlText(section)||'News';}
