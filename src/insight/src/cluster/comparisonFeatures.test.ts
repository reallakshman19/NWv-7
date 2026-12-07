import {it,expect} from 'vitest';
import {cosineSimilarity} from '../dedup/dedup';
import {createTopicFeatureContext,hasSharedNamedEventSignature} from './topicCohesion';
import type {InsightStory} from '../types';
it('reuses vector magnitudes without changing any numeric similarity result',()=>{
 const vectors=[[],[0,0],[1,0],[0,1],[-1,0],[1e-200,1e200],[1e-100,1e-100],[1.3,-2.7],[Infinity,1],[NaN,0],[1,2,3]];
 const magnitudes=new WeakMap<number[],number>();
 for(const a of vectors)for(const b of vectors)expect(Object.is(cosineSimilarity(a,b),cosineSimilarity(a,b,magnitudes))).toBe(true);
 const a=[1,0],b=[0,1];expect(cosineSimilarity(a,b)).toBe(0);a[1]=1;expect(cosineSimilarity(a,b)).toBeGreaterThan(0);
});
it('retains named event decisions with prepared title features',()=>{
 const titles=['Cyclone Fengal makes landfall','Storm Fengal nears Chennai','Cyclone Dana and Cyclone Fengal','storm fengal threatens coast','Chennai outage hits Acme Bank customers','Acme Bank outage affects Chennai customers','Acme Bank announces service launch','Delhi fire at New Delhi Airport','Police confirm Acme Bank arrest','G20 summit meeting in Paris','G20 summit meeting in Delhi',''];
 const rows=titles.map(title=>({title,publishedAt:1796602731397,entities:{orgs:[]}} as unknown as InsightStory));
 const context=createTopicFeatureContext();
 for(const a of rows)for(const b of rows)expect(hasSharedNamedEventSignature(a,b,context)).toBe(hasSharedNamedEventSignature(a,b));
});
