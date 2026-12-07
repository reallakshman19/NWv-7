import {deduplicateAndClusterSteps} from '../../utils/similarity.js';
export function getDuplicateHints(items = []) {
  const seen = new Map();
  const duplicates = [];
  items.forEach(item => {
    const key = item?.canonicalId || item?.id || item?.url || item?.title;
    if (!key) return;
    if (seen.has(key)) duplicates.push({ key, title: item?.title || '' });
    seen.set(key, true);
  });
  return duplicates.slice(0, 20);
}

export function* prepareSectionRankingSteps({timeEligibleItems,topFeedEvidence,settings,nowMs}){
 const dedupeOptions=settings.storyDeduplication??{};
 const dedupedItems=yield* deduplicateAndClusterSteps(timeEligibleItems,{
  ...(typeof dedupeOptions==='number'?{similarityThreshold:dedupeOptions}:dedupeOptions),
  freshnessFirst:true,
 });
 return {input:{sectionItems:{__all:dedupedItems},topFeedEvidence,settings,nowMs},duplicateHints:getDuplicateHints(dedupedItems)};
}

export function prepareSectionRanking(pool){const iterator=prepareSectionRankingSteps(pool);let step;do{step=iterator.next();}while(!step.done);return step.value;}
