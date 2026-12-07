import {mergeProviderRows,normalizeProviderRows,filterHomeSections} from './providerArticles.js';
const WEEK=168*3600000,LIMIT=3000;
// Only our own newly constructed immutable states are tagged. Disk and
// cross-tab objects are still normalized at the boundary.
const normalized=new WeakSet();
function owned(rows,at){const value={rows,at};normalized.add(value);return value;}
export const emptyArticleState=()=>owned([],0);
const retained=(row,now)=>now-(row.publishedAt||row.observedAt||now)<WEEK;
export function normalizeArticleState(value,now=Date.now()){
  if(value&&normalized.has(value))return mergeArticleState(value,[],value.at,now);
  const at=Number(value?.at)||0;
  const rows=(Array.isArray(value?.rows)?value.rows:[]).filter(row=>row&&typeof row==='object').map(row=>({...row,observedAt:Number(row.observedAt)||at||now,contentObservedAt:Number(row.contentObservedAt)||Number(row.fetchedAt)||Number(row.observedAt)||at||now}));
  return mergeArticleState(emptyArticleState(),normalizeProviderRows(rows,'unknown'),at,now);
}
export function mergeArticleState(state,rows,at=Date.now(),now=Date.now()){
  const stamp=Math.max(state.at||0,at||0);
  const previous=state.rows;
  let next=rows.length?mergeProviderRows(previous,rows):previous;
  const kept=next.filter(row=>retained(row,now));
  if(kept.length!==next.length)next=kept;
  // Preserve existing array/object identity when observations didn't change.
  if(next.length===previous.length&&next.every((row,i)=>row===previous[i]))next=previous;
  else next=next.sort((a,b)=>(b.publishedAt||0)-(a.publishedAt||0)||a.key.localeCompare(b.key)).slice(0,LIMIT);
  if(next===previous&&stamp===state.at&&normalized.has(state))return state;
  return owned(next,stamp);
}
export function reconcileArticleStates(previous,incoming,now=Date.now()){
  if(previous===incoming)return normalizeArticleState(previous,now);
  const old=normalizeArticleState(previous,now),next=normalizeArticleState(incoming,now);
  return old.at>next.at?mergeArticleState(next,old.rows,old.at,now):mergeArticleState(old,next.rows,next.at,now);
}
export function visibleArticleState(state,acquisition){return filterHomeSections(state.rows,acquisition.sections,acquisition.excludedPublishers);}
export function fallbackArticleState(state){return {...state,rows:state.rows.slice(0,300)};}
