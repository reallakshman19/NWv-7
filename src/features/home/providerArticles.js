// Provider transport only: no Main view model, section display limits or frontPage projection.
import { loadSectionsSnapshot } from '../../adapters/sectionsSnapshotLoader.js';
import { getPreferredFetchMode, FETCH_MODES } from '../../utils/fetchMode.js';
import { getRuntimeCapabilities } from '../../runtime/runtimeCapabilities.js';
import {getStorySourceFamily} from '../../services/topStories/topStoriesSourceIdentity.js';
import {expandNewsEvidenceRows} from '../../services/newsClusterEvidence.js';
import {AUTHORITY_MAX_AGE_MS,sectionPublicationTime,isSectionPublicationCurrent} from '../../adapters/sectionsSnapshotAuthority.js';
import {isPublicationArticleWithdrawn} from '../../adapters/sectionsReadingFallback.js';
import {canReadBundledHomePublication,readBundledHomePublication} from './bundledPublication.js';
import { HOME_SECTIONS, normalizeAcquisition } from './homeSettings.js';
import {articleImageCandidates} from './articlePresentation.js';
import { canonicalNewsUrl, newsIdentityKey, newsUrl } from '../../services/newsStoryIdentity.js';

export function publicationTime(article) {
  if (['missing','invalid','unknown','fetch_time_fallback','fetch_fallback','fetchedat','updated_parsed'].includes(String(article?.publishedAtSource || article?.timestampSource || '').trim().toLowerCase()) || ['low','unknown','fallback'].includes(String(article?.timestampConfidence||article?.publishedAtConfidence||'').trim().toLowerCase())) return null;
  const value = article?.publishedAt === null && article?.observedAt ? null : article?.publishedAt ?? article?.pubDate ?? article?.date;
  const numeric = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value));
  let ms = numeric ? Number(value) : Date.parse(value);
  if (numeric && ms > 0 && ms < 1e12) ms *= 1000;
  return Number.isFinite(ms) && ms > 0 && ms <= Date.now() + 300000 ? ms : null;
}
const observationTime = row => Number(row?.contentObservedAt)||Number(row?.observedAt)||Number(row?.fetchedAt)||0;
export function normalizeProviderRows(rows, section) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => {
    if (!row || typeof row !== 'object') return [];
    const title = String(row.title || row.headline || '').trim();
    if (!title) return [];
    const link=newsUrl(row)||canonicalNewsUrl(row.guid||row.sourceUrl||row.sourceLink);
    const key = link||newsIdentityKey(row);
    if (!key) return [];
    const {newsEvidenceRows:_newsEvidenceRows,topFeedEvidenceRows:_topFeedEvidenceRows,...report}=row;
    const ownSection=homeSection(row.section),lane=homeSection(section);
    const homeSections=articleHomeSections({...row,section:HOME_SECTIONS.includes(ownSection)?ownSection:lane},lane);
    const images=articleImageCandidates(row);
    return [{ ...report, title, key, link, section:HOME_SECTIONS.includes(ownSection)?ownSection:lane, homeSections, imageUrl:images[0]||null,imageAlternatives:images.slice(1), summary:row.summary||row.description||'', publishedAt: publicationTime(row), observedAt: Number(row.observedAt)||observationTime(row)||Date.now(), contentObservedAt: observationTime(row)||Date.now() }];
  });
}
export function mergeProviderRows(previous, incoming) {
  const byKey = new Map(previous.map(row => [row.key, row]));
  for (const row of incoming) {
    const old = byKey.get(row.key);
    if(old===row)continue;
    // Publication time is not the revision clock for the text of a report.
    const incomingClock=observationTime(row), oldClock=observationTime(old);
    const newer=old&&incomingClock&&oldClock&&incomingClock!==oldClock
      ?incomingClock>oldClock:(row.publishedAt||0)>=(old?.publishedAt||0);
    const preferred=!old||newer?row:old;
    const secondary=preferred===row?old:row;
    const primaryImages=articleImageCandidates(preferred),secondaryImages=articleImageCandidates(secondary);
    const mergedObservations=new Map();
    for(const observation of [...(Array.isArray(secondary?.imageObservations)?secondary.imageObservations:[]),...(Array.isArray(preferred?.imageObservations)?preferred.imageObservations:[])]){
      if(!observation||typeof observation.url!=='string')continue;
      if(!mergedObservations.has(observation.url)||(observation.checkedAt||0)>=(mergedObservations.get(observation.url).checkedAt||0))mergedObservations.set(observation.url,observation);
    }
    const mergedUrls=[...new Set([...primaryImages,...secondaryImages])];
    const imageObservations=[...mergedObservations.values()];
    const images=articleImageCandidates({imageUrl:mergedUrls[0],imageAlternatives:mergedUrls.slice(1),imageObservations});
    const summary=preferred.summary||preferred.description||secondary?.summary||secondary?.description||'';
    const description=preferred.description||preferred.summary||secondary?.description||secondary?.summary||'';
    const firstSeen=[Number(old?.observedAt),Number(row.observedAt)].filter(n=>Number.isFinite(n)&&n>0);
    const homeSections=[...new Set([...articleHomeSections(secondary),...articleHomeSections(preferred)])].sort();
    const next={...secondary,...preferred,sectionsReadingOnly:preferred.sectionsReadingOnly,sectionsPublicationAt:preferred.sectionsPublicationAt,homeSections,imageUrl:images[0]||null,imageAlternatives:images.slice(1),imageObservations:imageObservations.filter(item=>images.includes(item.url)),imageSource:primaryImages.length?preferred.imageSource:secondary?.imageSource,summary,description,observedAt:firstSeen.length?Math.min(...firstSeen):undefined,contentObservedAt:observationTime(preferred)||undefined};
    if(!old||JSON.stringify(old)!==JSON.stringify(next))byKey.set(row.key,next);
  }
  return [...byKey.values()].filter(row=>!isPublicationArticleWithdrawn(row,row.sectionsPublicationAt));
}
export function homeSection(section){
  const key=String(section||'').toLowerCase();
  return ({tn:'chennai',tamilnadu:'chennai',muscat:'local',oman:'local',buzz:'technology'})[key]||key;
}
// Acquisition lane membership is separate from article identity. A publisher
// report can appear in World and Business (or multiple regional lanes) without
// becoming two independently authored reports.
export function articleHomeSections(row,lane){
  return [...new Set([row?.section,...(Array.isArray(row?.homeSections)?row.homeSections:[]),lane].map(homeSection).filter(key=>HOME_SECTIONS.includes(key)))].sort();
}
export function filterHomeSections(rows,sections,excludedPublishers=[]){
  const blocked=new Set(excludedPublishers),allowed=new Set(sections);
  return rows.flatMap(row=>{
    if(blocked.has(getStorySourceFamily(row)))return [];
    const memberships=articleHomeSections(row),visible=memberships.filter(key=>allowed.has(key));
    if(!visible.length)return [];
    // Do not mutate the canonical observation when a layout changes filters.
    const primary=allowed.has(homeSection(row.section))?homeSection(row.section):visible[0];
    return [primary===row.section&&visible.length===memberships.length?row:{...row,section:primary,homeSections:visible}];
  });
}
// One lane projection per immutable publication and clock window. Mode-specific
// filters and merges remain independent; no Classic result is used as input.
const snapshotLanes=new WeakMap(),MAX_PROJECTIONS=16;
function snapshotEntry(snapshot,now){
  const bucket=Math.floor(now/60000);
  let entry=snapshotLanes.get(snapshot);
  if(!entry||entry.bucket!==bucket){entry={bucket,lanes:new Map(),projections:new Map()};snapshotLanes.set(snapshot,entry);}
  return entry;
}
function normalizedSnapshotLane(snapshot,lane,items,now,entry){
  if(!entry.lanes.has(lane)){
    const at=sectionPublicationTime(snapshot,lane);
    const readingOnly=snapshot.sectionPublication?.[lane]?.status==='retained'||!isSectionPublicationCurrent(snapshot,lane,now);
    const reports=expandNewsEvidenceRows(items).filter(row=>row&&typeof row==='object').map(row=>({...row,observedAt:Number(row.observedAt)||at||now,sectionsPublicationAt:at||undefined,sectionsReadingOnly:readingOnly||row.sectionsReadingOnly,contentObservedAt:Number(row.contentObservedAt)||Number(row.fetchedAt)||at||Number(row.observedAt)||now}));
    entry.lanes.set(lane,normalizeProviderRows(reports,lane));
  }
  return entry.lanes.get(lane);
}
export function rowsFromHomeSnapshot(snapshot,preferences){
  if(!snapshot||typeof snapshot!=='object')return [];
  const rows=[];
  const {sections,excludedPublishers}=normalizeAcquisition(preferences);
  const now=Date.now(),entry=snapshotEntry(snapshot,now);
  // Projection depends on membership and exclusions, not layout or refresh rate.
  // Independent consumers retain their own acquisition and composition state.
  const key=JSON.stringify([sections,excludedPublishers]);
  if(entry.projections.has(key))return entry.projections.get(key).filter(row=>!isPublicationArticleWithdrawn(row,row.sectionsPublicationAt));
  for(const [lane,items] of Object.entries(snapshot.sections||{})){
    if(!sections.includes(homeSection(lane))||!Array.isArray(items))continue;
    for(const row of filterHomeSections(normalizedSnapshotLane(snapshot,lane,items,now,entry).filter(row=>!isPublicationArticleWithdrawn(row,row.sectionsPublicationAt)),sections,excludedPublishers))rows.push(row);
  }
  const projection=mergeProviderRows([],rows);
  entry.projections.set(key,projection);
  if(entry.projections.size>MAX_PROJECTIONS)entry.projections.delete(entry.projections.keys().next().value);
  return projection.slice();
}
export async function acquireProviderArticles({ signal, force, onRows, onWarning, preferences, priority=()=>1, hasRetained=false }) {
  const {sections,providerMode,excludedPublishers}=normalizeAcquisition(preferences);
  if(!sections.length)return false;
  const runtime = getRuntimeCapabilities();
  const live = runtime.allowWideFeedFetch && (providerMode==='live'||(providerMode==='auto'&&getPreferredFetchMode() === FETCH_MODES.LIVE));
  if(providerMode==='live'&&!runtime.allowWideFeedFetch)onWarning('Live feeds unavailable on this host; using published providers.');
  const snapshot = async () => {
    let primaryDelivered=false,started=false,timer=null,resolveLocal;
    const controller=new AbortController(),cancel=()=>controller.abort();
    signal.addEventListener('abort',cancel,{once:true});
    const local=new Promise(resolve=>{resolveLocal=resolve;});
    const startLocal=()=>{
      if(started)return;
      started=true;
      void readBundledHomePublication(controller.signal).then(value=>{
        if(signal.aborted||controller.signal.aborted||primaryDelivered||!value){resolveLocal(false);return;}
        const rows=rowsFromHomeSnapshot(value,preferences);
                if(rows.length){
          const fetchedAt=Number(value.fetchedAt);
          const readingOnly=Date.now()-fetchedAt>AUTHORITY_MAX_AGE_MS;
          onRows(readingOnly?rows.map(row=>({...row,sectionsReadingOnly:true})):rows,{kind:'retained-publication',fetchedAt,readingOnly});
        }
        resolveLocal(rows.length>0);
      }).catch(()=>resolveLocal(false));
    };
    // Cold-start hedge: local publication need not wait through all retries.
    if(!hasRetained)timer=setTimeout(()=>{if(canReadBundledHomePublication())startLocal();},1000);
    let primaryFailed=false;
    try{
      const result=await loadSectionsSnapshot({force:force||providerMode==='live'||(providerMode==='auto'&&getPreferredFetchMode()===FETCH_MODES.LIVE),hard:force,signal});
      if(signal.aborted)return {primary:false,retained:false};
      const rows=rowsFromHomeSnapshot(result,preferences);
      if(rows.length){
        primaryDelivered=true;
        onRows(rows,{kind:result.provisional?'live':'published',fetchedAt:Number(result.fetchedAt),provisional:Boolean(result.provisional)});
        if(result.provisional)onWarning('Independent live sections are provisional; retained lanes keep their source timestamps.');
        if(result.runtimeDataSource?.fallback)onWarning('Alternate published provider in use.');
        return {primary:true,retained:false};
      }
    }catch{primaryFailed=true;}
    finally{clearTimeout(timer);if(primaryDelivered||signal.aborted){cancel();resolveLocal(false);signal.removeEventListener('abort',cancel);}}
    if(signal.aborted)return {primary:false,retained:false};
    if(primaryFailed)onWarning('Published authority unavailable; checking the last available publication.');
    try{startLocal();return {primary:false,retained:await local};}
    finally{cancel();signal.removeEventListener('abort',cancel);}
  };
  const feeds = async () => {
    if (!runtime.allowWideFeedFetch || signal.aborted) return false;
    const { fetchAndParseFeed, getSectionFeedUrls } = await import('../../services/rssAggregator.js');
    const tasks = sections.flatMap(section => getSectionFeedUrls(section).map(url => ({ section, url })));
    let cursor = 0, delivered = 0, failed = 0;
    await Promise.all(Array.from({ length: Math.min(6, tasks.length) }, async () => {
      while (!signal.aborted && cursor < tasks.length) {
        const { section, url } = tasks[cursor++];
        try {
          const rows = filterHomeSections(normalizeProviderRows(await fetchAndParseFeed(url, section, { signal,priority }), section),sections,excludedPublishers);
          if (!signal.aborted && rows.length) { delivered += rows.length; onRows(rows,{kind:'live',fetchedAt:Date.now()}); }
        } catch { if (!signal.aborted) failed++; }
      }
    }));
    if (failed) onWarning('Some live feeds did not respond.');
    return delivered > 0;
  };
  let usable=false;
  if(live){
    const results=await Promise.allSettled([snapshot(),feeds()]);
    usable=results.some(result=>result.status==='fulfilled'&&(result.value===true||result.value?.primary||result.value?.retained));
    if(results.some(result=>result.status==='rejected')&&!signal.aborted)onWarning('One provider was unavailable.');
  }else{
    let published={primary:false,retained:false};
    try{published=await snapshot();}catch{if(!signal.aborted)onWarning('Published provider unavailable.');}
    usable=published.primary||published.retained;
    if(!published.primary&&!signal.aborted){
      try{usable=(await feeds())||usable;}catch{onWarning('Live feeds unavailable.');}
    }
  }
  if(!usable&&!signal.aborted)onWarning('No matching articles received; retained articles remain available.');
  return usable;
}
