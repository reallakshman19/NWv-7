// Only numeric prioritization of already published, producer-scored stories.
import {orderAgeAdjustedIssues} from './insightAgeRanking.mjs';
import {selectDistinctIssues} from './insightIssuePresentation.mjs';
import {isStoryFirstManifest} from './insightStoryFirstPublication.js';
import rankPolicy from '../../config/insight_ranked_briefing.json';
export const editorialCriteria=Object.keys(rankPolicy.editorialWeights);
export function normalizeEditorialWeights(weights){
 if(!weights||editorialCriteria.some(k=>typeof weights[k]!=='number'||!Number.isFinite(weights[k])||weights[k]<0)||Object.keys(weights).some(k=>!editorialCriteria.includes(k)))return null;
 const sum=editorialCriteria.reduce((n,k)=>n+weights[k],0);
 return sum>0?Object.fromEntries(editorialCriteria.map(k=>[k,weights[k]/sum])):null;
}
export function validEditorialPool(pool,manifest){
 if(!pool||pool.version!==1||pool.referenceMs!==manifest.referenceMs||pool.preferenceFingerprint!==manifest.preferenceFingerprint||pool.rankingPolicyVersion!==manifest.rankingPolicyVersion||!Array.isArray(pool.stories)||pool.stories.length!==manifest.candidatePool?.count||!isStoryFirstManifest({...manifest,stories:pool.stories}))return false;
 if(JSON.stringify(pool.agePolicy??null)!==JSON.stringify(manifest.editorialPolicy?.ageDegradation??null))return false;
 if(JSON.stringify(pool.editionIntegrity??null)!==JSON.stringify(manifest.editionIntegrity??null))return false;
 if(pool.editionIntegrity&&pool.stories.some(s=>!['within-window','verified-material-update'].includes(s.eligibility?.reason)))return false;
 const grouped=selectDistinctIssues(pool.stories,rankPolicy.storyLimit);
 const ids=new Set(pool.stories.map(s=>s.id));
 if(manifest.candidatePool.issueCount!==undefined&&(new Set(pool.stories.map(s=>s.issueGroup)).size!==manifest.candidatePool.issueCount||pool.stories.some(s=>typeof s.issueGroup!=='string'||!ids.has(s.issueGroup))))return false;
 return grouped.length===manifest.stories.length&&manifest.stories.every((s,i)=>s.id===grouped[i]?.id&&s.detail===grouped[i]?.detail)&&pool.stories.every(s=>s.editorialScore?.version===1&&editorialCriteria.every(k=>Number.isFinite(s.editorialScore.values?.[k])&&s.editorialScore.values[k]>=0&&s.editorialScore.values[k]<=1));
}
export function rankEditorialPool(pool,weights){
 const w=normalizeEditorialWeights(weights);if(!w)return null;
 return selectDistinctIssues(orderAgeAdjustedIssues(pool.stories.map((s,i)=>({story:{...s,editorialScore:{...s.editorialScore,score:editorialCriteria.reduce((n,k)=>n+w[k]*s.editorialScore.values[k],0)}},i})).sort((a,b)=>b.story.editorialScore.score-a.story.editorialScore.score||(a.story.ageRanking?.baseRank??a.i)-(b.story.ageRanking?.baseRank??b.i)||a.i-b.i).map(x=>x.story),pool.editionIntegrity?.decisionAt??pool.referenceMs,pool.agePolicy),rankPolicy.storyLimit);
}
