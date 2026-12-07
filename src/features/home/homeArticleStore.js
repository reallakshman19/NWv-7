import {mergeProviderRows,normalizeProviderRows,filterHomeSections} from './providerArticles.js';
const WEEK=168*3600000;
export const emptyArticleState=()=>({rows:[],at:0});
export function normalizeArticleState(value,now=Date.now()){
  return mergeArticleState(emptyArticleState(),normalizeProviderRows(value?.rows,'unknown'),Number(value?.at)||0,now);
}
export function mergeArticleState(state,rows,at=Date.now(),now=Date.now()){
  return {rows:mergeProviderRows(state.rows,rows).filter(row=>now-(row.publishedAt||row.observedAt||now)<WEEK)
    .sort((a,b)=>(b.publishedAt||0)-(a.publishedAt||0)||a.key.localeCompare(b.key)).slice(0,3000),at:Math.max(state.at||0,at||0)};
}
export function visibleArticleState(state,acquisition){return filterHomeSections(state.rows,acquisition.sections,acquisition.excludedPublishers);}
export function fallbackArticleState(state){return {...state,rows:state.rows.slice(0,300)};}
