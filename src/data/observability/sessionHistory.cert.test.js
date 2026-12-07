import {describe,it,expect} from 'vitest';
import {createSessionHistory} from './sessionHistory.js';
import {createEmergencyHealth} from './emergencyHealth.js';
import {filterPublishedEvents,validRepository,createGitHubHistory} from './githubHistory.js';
const now=Date.parse('2026-12-07T10:00:00Z');
const event=(sequence,extra={})=>({eventId:'event-'+sequence,sessionId:'session',sequence,observedAt:now+sequence,moduleId:'sections',operation:'dataset-load',scopeId:'default',outcome:'success',usable:true,...extra});
describe('volatile capture and bounded history',()=>{
 it('retains critical observations and accounts for every eviction',()=>{
  const h=createSessionHistory({capacity:3,maxEstimatedBytes:100000});
  h.append(event(1,{outcome:'failed',usable:false}));h.append(event(2));h.append(event(3));h.append(event(4));
  expect(h.snapshot().map(e=>e.sequence)).toEqual([1,3,4]);expect(h.status()).toMatchObject({retained:3,dropped:1,uploaded:0});
  h.acknowledge(['event-1','event-3'],'batch');h.acknowledge(['event-1','event-3'],'batch');expect(h.status()).toMatchObject({retained:1,uploaded:2});
 });
 it('bounds estimated detail memory and rejects duplicate event IDs',()=>{
  const h=createSessionHistory({capacity:100,maxEstimatedBytes:4096});h.append(event(1));h.append(event(1));expect(h.status().retained).toBe(1);
  h.append(event(2,{detail:{rows:[{}]}}));expect(h.status()).toMatchObject({retained:1,dropped:1,estimatedBytes:2048});
 });
 it('resumes search from the cursor and preserves exact incident filtering',()=>{
  const h=createSessionHistory();for(let i=1;i<=100;i++)h.append(event(i),i===5?{incidentId:'inc-5',eventId:'event-5'}:null);
  const job=h.createSearch({dimension:'module',value:'sections',to:now+100,limit:8});expect(job.step(20)).toBe(false);while(!job.step(20)){}const page=job.result();
  expect(page.rows.map(x=>x.segment.ordinal)).toEqual([100,99,98,97,96,95,94,93]);
  expect(h.search({dimension:'module',value:'sections',to:now+100,limit:8,before:page.next}).rows[0].segment.ordinal).toBe(92);
  expect(h.search({dimension:'incident',value:'inc-5',to:now+100}).rows[0].matchingEventIds).toEqual(['event-5']);
  expect(filterPublishedEvents([event(5),event(6)],{dimension:'incident',value:'inc-5',to:now+100},[{incidentId:'inc-5',eventId:'event-5'}]).map(x=>x.eventId)).toEqual(['event-5']);
 });
 it('rejects public repository before writing and never embeds credentials in status',async()=>{
  expect(validRepository('../repo')).toBe(false);const requests=[];
  const gh=createGitHubHistory({fetcher:async(url,init)=>{requests.push({url,method:init.method});return new Response(JSON.stringify({private:false,default_branch:'main'}));}});
  await expect(gh.connect({repo:'owner/repo',token:'example-token'})).rejects.toThrow('GITHUB_PRIVATE_REPOSITORY_REQUIRED');
  expect(requests).toEqual([{url:'https://api.github.com/repos/owner/repo',method:'GET'}]);expect(gh.status()).toEqual({connected:false,repo:null,branch:null});
 });
 it('retains observed route faults when worker unavailable without inventing healthy state',()=>{
  const h=createEmergencyHealth({clock:()=>now});
  const e=event(1,{moduleId:'application',operation:'route-render',scopeId:'main',outcome:'failed',usable:false,reasonCodes:['APP-02']});
  h.observe(e);expect(h.snapshot().pages.main.severity).toBe('critical');h.observe({...e,observedAt:now+2,outcome:'unknown',usable:null});expect(h.snapshot().pages.main.severity).toBe('critical');
  h.observe({...e,observedAt:now+3,outcome:'success',usable:true});expect(h.snapshot().pages.main.severity).toBe('unknown');
 });
});
