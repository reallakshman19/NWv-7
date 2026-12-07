import {deduplicateAndCluster} from '../../utils/similarity.js';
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

export function prepareSectionRanking({timeEligibleItems,topFeedEvidence,settings,nowMs}){
 const dedupeOptions=settings.storyDeduplication??{};
 const dedupedItems=deduplicateAndCluster(timeEligibleItems,{
  ...(typeof dedupeOptions==='number'?{similarityThreshold:dedupeOptions}:dedupeOptions),
  freshnessFirst:true,
 });
 return {input:{sectionItems:{__all:dedupedItems},topFeedEvidence,settings,nowMs},duplicateHints:getDuplicateHints(dedupedItems)};
}
