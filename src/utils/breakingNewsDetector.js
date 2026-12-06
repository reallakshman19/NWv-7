// Compatibility adapter for callers outside the normal batch ranking path.
// It uses the same production classifier; live ranking itself is stateless.
import { evaluateBreakingRows, publicationTime, BREAKING_POLICY } from '../services/breakingNewsIntelligence.js';
import { stableNewsRowKey } from '../services/newsStoryIdentity.js';
export class BreakingNewsDetector {
  constructor(){this.newsMap=new Map();}
  checkBreakingNews(article,currentTime=Date.now()){
    if(!article?.title||!publicationTime(article.publishedAt))return {isBreaking:false,breakingScore:0,multiplier:1};
    this.cleanup(BREAKING_POLICY.maxAgeMs/60000,currentTime);
    this.newsMap.set(stableNewsRowKey(article),article);
    return evaluateBreakingRows([...this.newsMap.values()],currentTime).byRow.get(article)||{isBreaking:false,breakingScore:0,multiplier:1};
  }
  calculateSimilarity(a,b){
    const left=new Set(String(a||'').toLowerCase().split(/\s+/).filter(Boolean)),right=new Set(String(b||'').toLowerCase().split(/\s+/).filter(Boolean));
    return [...left].filter(w=>right.has(w)).length/Math.max(1,new Set([...left,...right]).size);
  }
  cleanup(maxAgeMinutes=BREAKING_POLICY.maxAgeMs/60000,now=Date.now()){
    let removed=0;
    for(const [key,row] of this.newsMap)if(now-publicationTime(row.publishedAt)>maxAgeMinutes*60000){this.newsMap.delete(key);removed++;}
    return removed;
  }
  getBreakingStories(now=Date.now()){return evaluateBreakingRows([...this.newsMap.values()],now).items.map(row=>({...row,sources:row.allSources}));}
}
export const breakingDetector=new BreakingNewsDetector();
