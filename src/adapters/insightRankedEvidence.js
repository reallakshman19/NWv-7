import {load as loadSections} from '../data/datasets/sectionsDataset.js';
import {loadAppSections,sectionPreferenceKey} from '../data/orchestrator/appSectionsRequest.js';
import {fingerprintPreference} from '../services/sectionRefreshState.js';
import {getSettings} from '../utils/storage.js';
import {expandNewsEvidenceRows} from '../services/newsClusterEvidence.js';
import {newsUrl} from '../services/newsStoryIdentity.js';
import {rankedInsightAnchors,compactInsightRankAuthority} from '../services/insightRankAuthority.js';
import {isInsightReportCurrent} from '../services/insightRetention.js';
import {getSnapshotStorySlot,isValidSnapshotStory,normalizeSnapshotStory} from './insightSnapshotIntake.js';
import {normalizeRawStories} from './insightNormalizeRows.js';

// The same request coordinator already used by Main/Buzz shares pending
// Sections acquisition. No extra source fetch or independent significance rank.
export async function loadInsightRankAuthority(){
 try{
  const preferenceKey=sectionPreferenceKey(getSettings());
  const envelope=await loadAppSections(loadSections,{reader:true,preferenceKey});
  const authority=envelope?.data?.insightRankAuthority;
  return authority?.preferenceFingerprint===fingerprintPreference(preferenceKey)?{...authority,source:envelope.source,freshness:envelope.freshness}:null;
 }catch(error){console.warn('[Insight] Top Stories authority unavailable:',error?.message||error);return null;}
}
const stamp=value=>typeof value==='number'?value:Date.parse(value);
export function rankedEvidenceForSlot(authority,slot,referenceMs){
 const seen=new Set(),rows=[];
 const ranked=rankedInsightAnchors(authority,referenceMs).flatMap(({story})=>[...expandNewsEvidenceRows([story]),story]);
 for(const original of [...ranked,...(authority?.supportingReports||[])]){
   const url=newsUrl(original);
   if(!url||seen.has(url))continue;
   const { newsEvidenceRows: _newsEvidenceRows, topFeedEvidenceRows: _topFeedEvidenceRows,_topStoryRank,...fields}=original;
   const row=normalizeSnapshotStory({...fields,id:url,url,canonicalUrl:url,
    publishedAt:stamp(original.publishedAt),title:original.title||original.headline});
   if(!isValidSnapshotStory(row)||!isInsightReportCurrent(row,referenceMs)||getSnapshotStorySlot(row,referenceMs)!==slot)continue;
   seen.add(url);rows.push(row);
 }
 return rows;
}
function appendMissingReports(existing,additional){
 const seen=new Set(existing.map(newsUrl).filter(Boolean));
 return [...existing,...additional.filter(row=>{const url=newsUrl(row);if(!url||seen.has(url))return false;seen.add(url);return true;})];
}
export function withRankedInsightEvidence(fetcher,authority,cfg){
 if(!authority)return fetcher;
 const mergeRaw=async(slot,options={})=>{
  const referenceMs=options.referenceMs??Date.now();
  const additional=rankedEvidenceForSlot(authority,slot,referenceMs);
  let original;
  try{original=await fetcher.snapshotRawFetcher(slot,options);}
  catch(error){if(!additional.length)throw error;console.warn('[Insight] retained ranked source reports supplement unavailable slot',slot,error?.message||error);original=[];}
  return appendMissingReports(Array.isArray(original)?original:[],additional);
 };
 const wrapped=async(slot)=>{
  const now=Date.now(),extra=rankedEvidenceForSlot(authority,slot,now);
  let original;
  try{original=await fetcher(slot);}
  catch(error){if(!extra.length)throw error;console.warn('[Insight] retained ranked source reports supplement unavailable slot',slot,error?.message||error);original=[];}
  const rows=Array.isArray(original)?original:[],seen=new Set(rows.map(newsUrl).filter(Boolean));
  const additional=await normalizeRawStories(extra.filter(row=>!seen.has(newsUrl(row))),slot,cfg,now);
  return appendMissingReports(rows,additional);
 };
 Object.assign(wrapped,fetcher,{topStoriesAuthority:compactInsightRankAuthority(authority)});
 if(typeof fetcher.snapshotRawFetcher==='function')wrapped.snapshotRawFetcher=mergeRaw;
 return wrapped;
}
