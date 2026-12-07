import {mergeProviderRows,normalizeProviderRows,filterHomeSections} from './providerArticles.js';
const WEEK=168*3600000;
export const emptyArticleState=()=>({rows:[],at:0});
export function normalizeArticleState(value,now=Date.now()){
  const at=Number(value?.at)||0;
  const rows=(Array.isArray(value?.rows)?value.rows:[]).filter(row=>row&&typeof row==='object').map(row=>({...row,observedAt:Number(row.observedAt)||at||now,contentObservedAt:Number(row.contentObservedAt)||Number(row.fetchedAt)||Number(row.observedAt)||at||now}));
  return mergeArticleState(emptyArticleState(),normalizeProviderRows(rows,'unknown'),at,now);
}
export function mergeArticleState(state,rows,at=Date.now(),now=Date.now()){
  return {rows:mergeProviderRows(state.rows,rows).filter(row=>now-(row.publishedAt||row.observedAt||now)<WEEK)
    .sort((a,b)=>(b.publishedAt||0)-(a.publishedAt||0)||a.key.localeCompare(b.key)).slice(0,3000),at:Math.max(state.at||0,at||0)};
}
export function reconcileArticleStates(previous,incoming,now=Date.now()){
  const old=normalizeArticleState(previous,now),next=normalizeArticleState(incoming,now);
  // Per-report revision authority wins; the state clock orders legacy ties only.
  return old.at>next.at?mergeArticleState(next,old.rows,old.at,now):mergeArticleState(old,next.rows,next.at,now);
}
export function visibleArticleState(state,acquisition){return filterHomeSections(state.rows,acquisition.sections,acquisition.excludedPublishers);}
export function fallbackArticleState(state){return {...state,rows:state.rows.slice(0,300)};}
