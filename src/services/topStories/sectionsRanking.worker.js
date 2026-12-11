import {prepareSectionRanking} from './sectionsRanking.js';
import {safeInsightRankAuthority} from '../insightRankAuthority.js';
import {evaluateTopStoriesCore} from './topStoriesCore.js';
import {compactTopStoriesEvaluation} from '../../data/observability/topStoriesAuditProjection.js';
let completed=null;
self.onmessage=({data})=>{
 try{
  if(data?.type==='run'){
   const {input,duplicateHints}=prepareSectionRanking(data.pool);
   const evaluation=evaluateTopStoriesCore(input,data.options);
   completed={evaluation,duplicateHints};
   self.postMessage({type:'ranked'});
  }else if(data?.type==='detail'&&completed){
   const {evaluation,duplicateHints}=completed;completed=null;
   self.postMessage({type:'result',frontPage:evaluation.selected,insightRankAuthority:safeInsightRankAuthority(evaluation),duplicateHints,summary:compactTopStoriesEvaluation(evaluation,data.limit)});
  }
 }catch(error){completed=null;self.postMessage({type:'error',message:error?.message||String(error)});}
};
