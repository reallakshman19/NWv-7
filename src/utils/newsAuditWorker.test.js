import {expect,it} from 'vitest';
import {computeAudit,computeAuditSteps} from './newsAuditCore.js';
import {prepareNewsAuditInput} from './newsAudit.js';
import {runCooperatively} from '../features/home/cooperativeProcessing.js';
it('preserves legacy audit output from a small worker payload and cooperative fallback',async()=>{
 const now=1700000000000;
 const news={world:[{id:'a',title:'Rail update',source:'BBC',sourceCount:2,allSources:['BBC','Reuters'],publishedAt:now-1000,impactScore:7,isBreaking:true,summary:'not needed for audit'},{id:'b',title:'Another report',source:'BBC',publishedAt:now-10000,impactScore:1}]};
 const settings={followedTopics:[{query:'rail'}],newsSources:{bbc:true}},history={world:['a']};
 const expected=computeAudit(news,settings,history,now);
 const input=prepareNewsAuditInput(news,settings,history,now);
 expect(input.newsData.world[0]).not.toHaveProperty('summary');
 expect(await runCooperatively(computeAuditSteps(input.newsData,input.settings,input.history,input.referenceMs))).toEqual(expected);
 expect(expected.combinedAudit.a.persistenceBadge).toBe('🌩️');
 expect(expected.combinedAudit.a.breakingVerified).toBe('✅');
});
