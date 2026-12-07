import {it,expect} from 'vitest';
import {deduplicateAndCluster,deduplicateAndClusterSteps} from '../../utils/similarity.js';
import {evaluateTopStoriesCore,evaluateTopStoriesSteps} from '../../services/topStories/topStoriesCore.js';
import {runCooperatively} from './cooperativeProcessing.js';
const now=1700000000000;
const rows=Array.from({length:24},(_,i)=>({id:'report-'+i,title:'Public transport update district '+i,url:'https://www.bbc.com/news/'+i,source:'BBC',publishedAt:now-1000-i*1000,section:'world'}));
it('cooperative clustering and ranking preserve complete ordered results',async()=>{
 const direct=deduplicateAndCluster(rows,{freshnessFirst:true});
 let slices=0;const schedule=fn=>{slices++;setTimeout(fn,0);};
 const clustered=await runCooperatively(deduplicateAndClusterSteps(rows,{freshnessFirst:true}),{schedule});
 expect(clustered).toEqual(direct);
 const input={sectionItems:{world:clustered},nowMs:now};
 expect(await runCooperatively(evaluateTopStoriesSteps(input),{schedule})).toEqual(evaluateTopStoriesCore(input));
 expect(slices).toBeGreaterThan(1);
});
it('cancels a cooperative clustering job without publishing its partial result',async()=>{
 const controller=new AbortController();
 const promise=runCooperatively(deduplicateAndClusterSteps(rows),{signal:controller.signal});
 controller.abort();
 await expect(promise).rejects.toMatchObject({name:'AbortError'});
});
