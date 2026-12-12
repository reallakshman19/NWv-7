// Only numeric prioritization of already published, producer-scored stories.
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
 return manifest.stories.every((s,i)=>s.id===pool.stories[i]?.id&&s.detail===pool.stories[i]?.detail)&&pool.stories.every(s=>s.editorialScore?.version===1&&editorialCriteria.every(k=>Number.isFinite(s.editorialScore.values?.[k])&&s.editorialScore.values[k]>=0&&s.editorialScore.values[k]<=1));
}
export function rankEditorialPool(pool,weights){
 const w=normalizeEditorialWeights(weights);if(!w)return null;
 return pool.stories.map((s,i)=>({story:{...s,editorialScore:{...s.editorialScore,score:editorialCriteria.reduce((n,k)=>n+w[k]*s.editorialScore.values[k],0)}},i})).sort((a,b)=>b.story.editorialScore.score-a.story.editorialScore.score||a.i-b.i).slice(0,rankPolicy.storyLimit).map(x=>x.story);
}
