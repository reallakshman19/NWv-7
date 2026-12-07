import { normalizeNewspaperHomeSettings } from '../homeSettings.js';
import { newsIdentityConflict } from '../../../services/newsStoryIdentity.js';
import { compareStorySimilarity } from '../../../utils/similarity.js';
import { createCandidateIndex, titleText, termOverlap } from '../articleCandidates.js';
import {scoreTopStoryCandidate} from '../../../services/topStories/topStoriesCore.js';
import {captureNewsEvidenceRows} from '../../../services/newsClusterEvidence.js';
function score(row) {
  const value = row.impactScore ?? row.score ?? row.rankingScore;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
function sameCoverage(a,b,settings) {
  if(newsIdentityConflict(a,b)) return false;
  const x=a.eventId||a.event_id,y=b.eventId||b.event_id;
  if(x&&y) return String(x)===String(y);
  if(!a.publishedAt||!b.publishedAt||Math.abs(a.publishedAt-b.publishedAt)>settings.hours*3600000) return false;
  const left=titleText(a),right=titleText(b);
  if(left&&left===right&&left.split(' ').length>=4) return true;
  const {shared,ratio}=termOverlap(a,b);
  return shared>=3&&ratio>=0.75&&compareStorySimilarity(a,b,{newsIdentity:true,similarityThreshold:settings.similarity}).titleSimilarity>=settings.similarity;
}
function family(row) { return String(row.sourceGroup||row.publisherFamily||row.source||'').trim().toLowerCase(); }
function category(row) {
  const key=String(row.section||'').toLowerCase();
  return ({tn:'chennai',tamilnadu:'chennai',muscat:'local',oman:'local',social:'technology'})[key]||key;
}
export function* newspaperCompositionSteps(rows, preferences, now = Date.now(), cache=null) {
  const settings=normalizeNewspaperHomeSettings(preferences);
  const candidates=rows.filter(row=>row.publishedAt==null||now-row.publishedAt<=settings.hours*3600000);
  const classic=settings.editorialRanking==='classic',chronological=settings.editorialRanking==='chronological';
  const ranking=classic||chronological?[]:candidates.map(score).filter(Number.isFinite);
  const min=ranking.length?Math.min(...ranking):0,max=ranking.length?Math.max(...ranking):0;
  const freshness=row=>row.publishedAt ? Math.max(0,Math.min(1,1-(now-row.publishedAt)/(settings.hours*3600000))) : 0;
  const merit=row=>{
    if(chronological)return freshness(row);
    if(classic){const rank=row._newspaperEditorialRank?.normalizedScore;return Number.isFinite(rank)?settings.rankingWeight*rank+(1-settings.rankingWeight)*freshness(row):freshness(row);}
    const rank=score(row);
    if(rank==null||max===min) return freshness(row);
    return settings.rankingWeight*(rank-min)/(max-min)+(1-settings.rankingWeight)*freshness(row);
  };
  const order=(a,b)=>merit(b)-merit(a)||(b.publishedAt||0)-(a.publishedAt||0)||a.key.localeCompare(b.key);
  const compare=(a,b)=>sameCoverage(a,b,settings);
  const matches=cache?cache.prepare(candidates,JSON.stringify([settings.hours,settings.similarity]),compare):compare;
  const groups=[],index=createCandidateIndex();
  candidates.sort(order);
  const membership=cache?.membership(candidates,JSON.stringify([settings.hours,settings.similarity]));
  const assignments=[];
  for(let position=0;position<candidates.length;position++) {
    const article=candidates[position];
    let id=position<(membership?.prefix||0)?membership.assignments[position]:-1;
    if(id<0)for(const candidate of index.find(article)) { yield; let compatible=true;for(const row of groups[candidate]){if(!matches(row,article)){compatible=false;break;}yield;}if(compatible){id=candidate;break;} }
    if(id<0)id=groups.length;
    if(!groups[id])groups[id]=[];
    assignments.push(id);
    groups[id].push(article);index.add(article,id);yield;
  }
  membership?.commit(assignments);
  const remaining=[];let rankingFallback=false;
  for(const group of groups){
    const row={...group[0],relatedCoverage:group.slice(1)};
    if(classic){
      // Same evidence-aware scoring as Classic, but NEVER its admission/slot
      // limits: Newspaper owns its wider window and editorial layout.
      try{row._newspaperEditorialRank=scoreTopStoryCandidate({...row,newsEvidenceRows:captureNewsEvidenceRows(group)},{nowMs:now})._topStoryRank;}
      catch{rankingFallback=true;}
    }
    remaining.push(row);yield;
  }
  const sectionCounts=new Map(),sourceCounts=new Map(),selected=[];
  const total=settings.headlinesCount+settings.leadsCount+settings.briefsCount;
  // Soft diversity: no hard quota, unused space or dropped lead solely due to source/category.
  const adjusted=row=>merit(row)-(chronological?0:settings.diversity)*(0.55*Math.log1p(sectionCounts.get(category(row))||0)+0.45*Math.log1p(sourceCounts.get(family(row))||0));
  while(remaining.length&&selected.length<total) {
    let best=0;
    for(let i=1;i<remaining.length;i++) {
      if(i%32===0)yield;
      const delta=adjusted(remaining[i])-adjusted(remaining[best]);
      if(delta>1e-9||(Math.abs(delta)<=1e-9&&order(remaining[i],remaining[best])<0)) best=i;
    }
    const [row]=remaining.splice(best,1);selected.push(row);
    if(category(row))sectionCounts.set(category(row),(sectionCounts.get(category(row))||0)+1);
    if(family(row))sourceCounts.set(family(row),(sourceCounts.get(family(row))||0)+1);
    yield;
  }
  const leadEnd=settings.headlinesCount+settings.leadsCount;
  return {headlines:selected.slice(0,settings.headlinesCount),leads:selected.slice(settings.headlinesCount,leadEnd),briefs:selected.slice(leadEnd),enableImages:settings.enableImages, candidateCount:candidates.length, distinctCoverageCount:groups.length,editorialRanking:settings.editorialRanking,rankingFallback};
}

export function composeNewspaper(rows, preferences, now=Date.now()) {
  const iterator=newspaperCompositionSteps(rows,preferences,now);
  let step;do{step=iterator.next();}while(!step.done);
  return step.value;
}
