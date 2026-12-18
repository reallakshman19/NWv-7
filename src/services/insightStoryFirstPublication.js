import {newsUrl} from './newsStoryIdentity.js';
import rankPolicy from '../../config/insight_ranked_briefing.json';
const validAlternate=s=>s.alternateBriefings===undefined||Array.isArray(s.alternateBriefings)&&s.alternateBriefings.every(a=>typeof a.id==='string'&&a.id!==s.id&&typeof a.title==='string'&&typeof a.detail==='string'&&/^detail-[a-f0-9]{64}\.json$/.test(a.detail))&&new Set(s.alternateBriefings.map(a=>a.id)).size===s.alternateBriefings.length;
export function validEditionIntegrity(value){
 const e=value?.editionIntegrity;
 return e?.version===1&&e.sourceReferenceMs===value.referenceMs&&e.rankedAt===value.rankedAt&&
  Number.isSafeInteger(e.decisionAt)&&e.decisionAt>=value.referenceMs&&e.capture?.sealedAt===e.decisionAt&&
  Number.isInteger(e.metrics?.eligible)&&e.metrics.eligible>=0&&e.metrics.eligible===value.candidatePool?.count;
}
// A separately reported continuation may enter only through a prior Top 50
// anchor and an explicit producer certificate; it has no invented Main rank.
function validMaterialContinuation(s,edition){
 const r=s.eligibility?.receipt;
 return edition?.version===1&&s.rankAnchors.length===0&&s.eligibility?.reason==='verified-material-update'&&
  typeof r?.anchorUrl==='string'&&r.anchorUrl!==s.anchorUrl&&r.updateUrl===s.anchorUrl&&typeof r.eventId==='string'&&
  Number.isFinite(r.firstReportedAt)&&Number.isFinite(r.observedAt)&&r.firstReportedAt<=r.observedAt&&r.observedAt<=edition.decisionAt&&
  s.sourcePublishedAt===r.firstReportedAt&&s.firstObservedAt===r.observedAt&&
  s.editorialEvidence?.contributions>=1&&s.editorialScore?.values?.importance===0;
}
export function isStoryFirstManifest(value){
 return Boolean(value?.version===1&&Number.isFinite(value.rankedAt)&&value.rankedAt>0&&Number.isFinite(value.referenceMs)&&value.referenceMs>=value.rankedAt&&typeof value.preferenceFingerprint==='string'&&typeof value.rankingPolicyVersion==='string'&&Array.isArray(value.stories)&&(value.editionIntegrity===undefined||validEditionIntegrity(value))&&value.stories.every(s=>typeof s.id==='string'&&typeof s.title==='string'&&/^detail-[a-f0-9]{64}\.json$/.test(s.detail)&&Array.isArray(s.memberUrls)&&Array.isArray(s.rankAnchors)&&s.rankAnchors.every(a=>Number.isInteger(a.rank)&&a.rank>=1&&a.rank<=rankPolicy.candidateLimit&&s.memberUrls.includes(a.url))&&validAlternate(s)&&Array.isArray(s.angleLabels)&&(value.selectionMode==='rolling-evidence'?(validMaterialContinuation(s,value.editionIntegrity)||s.editorialEvidence?.contributions>=rankPolicy.minimumDistinctAngles&&s.rankAnchors.length>0&&s.rankAnchors.every(a=>Number.isFinite(a.rankedAt)&&a.rankedAt<=value.referenceMs&&a.provenance==='snapshot-reference'&&typeof a.sourceSnapshotHash==='string'&&a.sourceSnapshotHash.length>0)):s.angleCount>=rankPolicy.minimumDistinctAngles))&&new Set(value.stories.map(s=>s.id)).size===value.stories.length);
}
export function selectStoryFirstEdition(manifest,authority,fingerprint){
 if(!isStoryFirstManifest(manifest))return {stories:[],provenance:'unavailable',rankedAt:null,rankedCount:0};
 if(manifest.selectionMode==='rolling-evidence'){
  if(manifest.preferenceFingerprint!==fingerprint)return {stories:[],provenance:'incompatible-preferences',rankedAt:manifest.rankedAt,rankedCount:manifest.rankedCount};
  const stories=manifest.stories.map(s=>{
   const witness=s.rankHighlight&&s.memberUrls.includes(s.rankHighlight.url)&&Number.isInteger(s.rankHighlight.rank)&&s.rankHighlight.rank>=1&&s.rankHighlight.rank<=rankPolicy.candidateLimit&&Number.isFinite(s.rankHighlight.rankedAt)&&s.rankHighlight.rankedAt<=manifest.referenceMs?s.rankHighlight:[...s.rankAnchors].sort((a,b)=>a.rank-b.rank||b.rankedAt-a.rankedAt)[0];
   return {...s,topRank:witness?.rank??null,topRankAt:witness?.rankedAt??null};
  }).slice(0,rankPolicy.storyLimit);
  return {stories,provenance:'rolling-reference',rankedAt:manifest.rankedAt,rankedCount:manifest.rankCoverage?.candidateCount??manifest.rankedCount};
 }
 const matching=authority?.version===1&&authority.preferenceFingerprint===fingerprint&&authority.rankingPolicyVersion===manifest.rankingPolicyVersion&&Array.isArray(authority.rows)&&Number.isFinite(authority.rankedAt);
 const byUrl=new Map();
 for(const story of manifest.stories)for(const url of story.memberUrls){if(!byUrl.has(url))byUrl.set(url,[]);byUrl.get(url).push(story);}
 if(matching){
  const selected=new Map();
  const rows=authority.rows.filter(r=>Number.isInteger(r.rank)&&r.rank>=1&&r.rank<=rankPolicy.candidateLimit).sort((a,b)=>a.rank-b.rank);
  for(const row of rows){const candidates=byUrl.get(newsUrl(row.story));if(candidates?.length===1&&!selected.has(candidates[0].id))selected.set(candidates[0].id,{...candidates[0],topRank:row.rank,rankedTitle:row.story.title||candidates[0].title});}
  // A zero match is a real incomplete current edition, not permission to
  // silently relabel previous rankings. Preserve a separately marked view.
  if(selected.size)return {stories:[...selected.values()].slice(0,rankPolicy.storyLimit),provenance:'current-rank',rankedAt:authority.rankedAt,rankedCount:rows.length};
 }
 if(manifest.preferenceFingerprint!==fingerprint)return {stories:[],provenance:'incompatible-preferences',rankedAt:manifest.rankedAt,rankedCount:manifest.rankedCount};
 const stories=manifest.stories.map(s=>({...s,topRank:Math.min(...s.rankAnchors.map(a=>a.rank))})).filter(s=>Number.isFinite(s.topRank)).sort((a,b)=>a.topRank-b.topRank).slice(0,rankPolicy.storyLimit);
 return {stories,provenance:'published-reference',rankedAt:manifest.rankedAt,rankedCount:manifest.rankedCount};
}
