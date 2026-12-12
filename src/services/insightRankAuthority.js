import policy from '../../config/insight_ranked_briefing.json';
import {TOP_STORIES_RANKER_VERSION,selectTopStorySlots} from './topStories/topStoriesCore.js';
import {getTopStoriesPolicy} from './topStories/topStoriesPolicy.js';
import {isTopStoryTimeEligible} from './topStories/topStoriesSignals.js';
import {newsUrl} from './newsStoryIdentity.js';

export {policy as INSIGHT_RANK_POLICY};

// Reuse the same already-scored candidates and existing slot selector. The
// original evaluation, selected Main rows, score trace and display depth are
// never mutated. Position in the selected Top 50 is the published rank, not
// the raw score position before editorial slot admission.
export function buildInsightRankAuthority(evaluation){
 if(!evaluation||!Array.isArray(evaluation.scoredCandidates)||!Number.isFinite(evaluation.nowMs))return null;
 const extended=getTopStoriesPolicy({...evaluation.policySnapshot,limit:policy.candidateLimit});
 const extendedRows=selectTopStorySlots(evaluation.scoredCandidates,{policy:extended,limit:policy.candidateLimit});
 const main=Array.isArray(evaluation.selected)?evaluation.selected:[];
 const prefixPreserved=main.every((story,i)=>newsUrl(story)===newsUrl(extendedRows[i]));
 // Underfill is informative: retain Main's actual order if the extension differs.
 const selected=prefixPreserved?extendedRows:main.slice(0,policy.candidateLimit);
 const rankDiagnostics={scored:evaluation.scoredCandidates.length,admitted:evaluation.admittedCandidates?.length??null,mainSelected:main.length,extendedSelected:extendedRows.length,prefixPreserved,underfill:Math.max(0,policy.candidateLimit-selected.length),slotBands:evaluation.scoredCandidates.reduce((out,row)=>{const band=row._topStoryRank?.slotBand||'unknown';out[band]=(out[band]||0)+1;return out;},{})};
 return {version:1,rankingPolicyVersion:TOP_STORIES_RANKER_VERSION,rankedAt:evaluation.nowMs,rankDiagnostics,rows:selected.map((story,index)=>({rank:index+1,story}))};
}
export function safeInsightRankAuthority(evaluation){
 try{return buildInsightRankAuthority(evaluation);}
 catch(error){console.warn('[Insight] shared ranking extension unavailable:',error?.message||error);return null;}
}
// Store the compact parent authority, not a duplicate of every source report.
export function compactInsightRankAuthority(authority){
 if(!authority||!Array.isArray(authority.rows))return null;
 const {supportingReports:_supportingReports,...metadata}=authority;
 return {...metadata,rows:authority.rows.map(({rank,story})=>({rank,story:{
  id:story.id,title:story.title,summary:story.summary||story.excerpt,eventDate:story.eventDate,eventOccurrenceId:story.eventOccurrenceId,incidentId:story.incidentId,canonicalUrl:newsUrl(story),publishedAt:story.publishedAt,
  timestampConfidence:story.timestampConfidence||story.publishedAtConfidence,
  publishedAtSource:story.publishedAtSource||story.timestampSource,
  fetchedAt:story.fetchedAt,status:story.status,expiresAt:story.expiresAt,expiryAt:story.expiryAt
 }}))};
}
// The reader prefers the actual Main edition. Cached Insight evidence may
// fill startup only when it is compatible with current Main membership.
export function chooseInsightRankAuthority(live,cached,frontPage,preferenceFingerprint){
 const valid=value=>value?.version===1&&value.preferenceFingerprint===preferenceFingerprint&&Array.isArray(value.rows);
 if(valid(live))return live;
 if(!valid(cached))return null;
 if(Array.isArray(frontPage)&&frontPage.length){
  const ranked=cached.rows.map(row=>newsUrl(row.story));
  let cursor=-1;
  for(const row of frontPage){const next=ranked.indexOf(newsUrl(row),cursor+1);if(next<0)return null;cursor=next;}
 }
 return cached;
}
export function rankedInsightAnchors(authority,now){
 if(authority?.version!==1||!Array.isArray(authority.rows)||!Number.isFinite(authority.rankedAt)||authority.rankedAt>now)return [];
 const rankPolicy=getTopStoriesPolicy();
 return authority.rows.filter(entry=>entry?.story).filter(({rank,story})=>Number.isInteger(rank)&&rank>=1&&rank<=policy.candidateLimit&&newsUrl(story)&&
  isTopStoryTimeEligible(story,now,rankPolicy)&&! /^(withdrawn|removed|expired|retracted)$/i.test(String(story.status||''))&&
  ![story.expiresAt,story.expiryAt].some(value=>value&&(typeof value==='number'?value:Date.parse(value))<=now))
  .sort((a,b)=>a.rank-b.rank);
}
