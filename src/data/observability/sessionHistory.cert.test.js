import {describe,it,expect} from 'vitest';
import {createSessionHistory} from './sessionHistory.js';
import {createEmergencyHealth} from './emergencyHealth.js';
import {filterPublishedEvents,validRepository,createGitHubHistory,pagePublishedFiles} from './githubHistory.js';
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
  const job=h.createSearch({dimension:'module',value:'sections',to:now+100,limit:8});expect(job.step(20)).toBe(false);while(!job.step(20)){/* drain deterministic cursor */}const page=job.result();
  expect(page.rows.map(x=>x.segment.ordinal)).toEqual([100,99,98,97,96,95,94,93]);
  expect(h.search({dimension:'module',value:'sections',to:now+100,limit:8,before:page.next}).rows[0].segment.ordinal).toBe(92);
  expect(h.search({dimension:'incident',value:'inc-5',to:now+100}).rows[0].matchingEventIds).toEqual(['event-5']);
  expect(filterPublishedEvents([event(5),event(6)],{dimension:'incident',value:'inc-5',to:now+100},[{incidentId:'inc-5',eventId:'event-5'}]).map(x=>x.eventId)).toEqual(['event-5']);
 });
 it('rejects public repository before writing and never embeds credentials in status',async()=>{
  expect(validRepository('../repo')).toBe(false);const requests=[];
  const gh=createGitHubHistory({fetcher:async(url,init)=>{requests.push({url,method:init.method});return new Response(JSON.stringify({private:false,default_branch:'main'}));}});
  await expect(gh.connect({repo:'owner/repo',token:'example-token'})).rejects.toThrow('GITHUB_PRIVATE_REPOSITORY_REQUIRED');
  expect(requests).toEqual([{url:'https://api.github.com/repos/owner/repo',method:'GET'}]);expect(gh.status()).toEqual({connected:false,repo:null,branch:null,repositoryId:null});
 });
 it('retains observed route faults when worker unavailable without inventing healthy state',()=>{
  const h=createEmergencyHealth({clock:()=>now});
  const e=event(1,{moduleId:'application',operation:'route-render',scopeId:'main',outcome:'failed',usable:false,reasonCodes:['APP-02']});
  h.observe(e);expect(h.snapshot().pages.main.severity).toBe('critical');h.observe({...e,observedAt:now+2,outcome:'unknown',usable:null});expect(h.snapshot().pages.main.severity).toBe('critical');
  h.observe({...e,observedAt:now+3,outcome:'success',usable:true});expect(h.snapshot().pages.main.severity).toBe('unknown');
 });
});

it('publishes a content-addressed private batch once, rechecks privacy, and reads exact incident links',async()=>{
 const files=new Map(),calls=[];let privateRepo=true;
 const fetcher=async(url,init)=>{
   calls.push({url,method:init.method});
   if(url==='https://api.github.com/repos/owner/private-history')return new Response(JSON.stringify({private:privateRepo,default_branch:'main'}));
   const key=url.split('?')[0];
   if(init.method==='PUT'){
     const body=JSON.parse(init.body);if(files.has(key))return new Response('{}',{status:422});
     files.set(key,JSON.parse(Buffer.from(body.content,'base64').toString('utf8')));return new Response(JSON.stringify({content:{sha:'a'.repeat(40)}}),{status:201});
   }
   if(!files.has(key))return new Response('{}',{status:404});
   return new Response(JSON.stringify(files.get(key)));
 };
 const gh=createGitHubHistory({fetcher});await gh.connect({repo:'owner/private-history',token:'example-token'});
 const e=event(1),transition={eventId:e.eventId,incidentId:'inc-1',operationKey:'sections|dataset-load|default|-',observedAt:e.observedAt,state:'active',transition:'detected'};
 const first=await gh.publish([e],undefined,[transition]);const second=await gh.publish([e],undefined,[transition]);
 expect(first.id).toBe(second.id);expect(files.size).toBe(1);expect(calls.filter(c=>c.method==='PUT')).toHaveLength(1);
 const read=await gh.read(first.day,first.id+'.json');expect(read.events[0].eventId).toBe(e.eventId);expect(read.transitions).toEqual([transition]);
 expect(gh.status()).not.toHaveProperty('token');privateRepo=false;await expect(gh.publish([event(2)])).rejects.toThrow('GITHUB_PRIVATE_REPOSITORY_REQUIRED');expect(files.size).toBe(1);
 gh.disconnect();expect(gh.status().connected).toBe(false);
});

it('distinguishes published history from a complete volatile query',()=>{const h=createSessionHistory();h.append(event(1));h.append(event(2));h.acknowledge(['event-1'],'batch');const result=h.search({to:now+2});expect(result.rows).toHaveLength(1);expect(result.indexComplete).toBe(false);expect(result.coverage).toEqual({evicted:0,published:1});});

it('does not reconnect after a cancelled or superseded connection and rechecks privacy on read',async()=>{let finish;const gh=createGitHubHistory({fetcher:()=>new Promise(resolve=>{finish=resolve;})});const pending=gh.connect({repo:'owner/private-history',token:'example-token'});gh.disconnect();finish(new Response(JSON.stringify({private:true,default_branch:'main'})));await expect(pending).rejects.toThrow('GITHUB_DEFERRED');expect(gh.status().connected).toBe(false);});

it('uses a stable continuation when new files are inserted ahead of a page',()=>{const first=pagePublishedFiles(['b','c','d','e','f']);expect(first).toEqual({files:['b','c','d','e'],next:'e'});expect(pagePublishedFiles(['a','b','c','d','e','f'],first.next)).toEqual({files:['f'],next:null});});
it('revokes a disconnected target before sending a queued write',async()=>{let finish,puts=0;const gh=createGitHubHistory({fetcher:async(url,init)=>{if(init.method==='PUT'){puts++;return new Response('{}');}if(url.endsWith('/private-history'))return new Response(JSON.stringify({private:true,default_branch:'main'}));return new Promise(resolve=>{finish=resolve;});}});await gh.connect({repo:'owner/private-history',token:'example-token'});const pending=gh.publish([event(1)]);await viWait(()=>!!finish);gh.disconnect();finish(new Response('{}',{status:404}));await expect(pending).rejects.toThrow('GITHUB_DEFERRED');expect(puts).toBe(0);});
async function viWait(predicate){for(let i=0;i<100&&!predicate();i++)await new Promise(resolve=>setTimeout(resolve,5));if(!predicate())throw Error('Request not reached');}
it('acknowledges a confirmed write even when cancellation arrives with the response',async()=>{const controller=new AbortController(),commits=[];const gh=createGitHubHistory({fetcher:async(url,init)=>{if(url.endsWith('/private-history'))return new Response(JSON.stringify({private:true,default_branch:'main'}));if(init.method==='PUT'){controller.abort();return new Response('{}',{status:201});}return new Response('{}',{status:404});}});await gh.connect({repo:'owner/private-history',token:'example-token'});const result=await gh.publish([event(1)],controller.signal,[],value=>commits.push(value));expect(commits).toEqual([result]);expect(result.count).toBe(1);});


it('does not double count overlapping confirmed event IDs across publication batches',()=>{
 const h=createSessionHistory();h.append(event(1));h.append(event(2));h.append(event(3));
 h.acknowledge(['event-1','event-2'],'batch-a');
 h.acknowledge(['event-2','event-3'],'batch-b');
 expect(h.status()).toMatchObject({retained:0,uploaded:3});
 h.acknowledge(['event-1','event-2'],'batch-a');expect(h.status().uploaded).toBe(3);
});
