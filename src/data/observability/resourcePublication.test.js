import {describe,it,expect} from 'vitest';
import {createPublicationCustody} from './publicationCustody.js';
import {createSessionHistory} from './sessionHistory.js';
import {createGitHubHistory} from './githubHistory.js';
import {createAdaptiveBudget,resolveSmartPolicy} from './smartWorkerPolicy.js';
import {createDispatch} from './dispatch.js';
import {aggregateDelta} from './historyAggregates.js';
const now=Date.parse('2026-12-07T10:00:00Z');
const event=(sequence,extra={})=>({eventId:'e-'+sequence,sessionId:'s',sequence,observedAt:now+sequence,moduleId:'main',operation:'dataset-load',scopeId:'default',outcome:'success',usable:true,coverage:'full',delivery:'primary',...extra});
describe('resource-aware publication and configurable worker',()=>{
 it('keeps unresolved batches isolated by target with bounded explicit eviction',()=>{
  const c=createPublicationCustody({limit:2}),a={events:[event(1)],writeAttempted:true},b={events:[event(2)],writeAttempted:false};
  c.put('a',a);c.put('b',b);expect(c.get('a')).toBe(a);expect(c.status('b')).toMatchObject({pendingBatches:2,otherTargetBatches:1,uncertainBatches:1});
  c.acknowledge('a',b);expect(c.get('a')).toBe(a);c.put('c',{events:[event(3)],writeAttempted:true});expect(c.get('a')).toBe(a);expect(c.get('b')).toBeNull();expect(c.status('c')).toMatchObject({pendingBatches:2,custodyEvictions:1,uncertainEvictions:0});
  // When every target has an unresolved write, report unavoidable loss.
  c.put('d',{events:[event(4)],writeAttempted:true});expect(c.status('d')).toMatchObject({pendingBatches:2,custodyEvictions:2,uncertainEvictions:1});
 });
 it('selects the oldest retained UTC day without scanning unrelated days and preserves transition evidence',()=>{
  const h=createSessionHistory({capacity:4}),t={eventId:'e-1',incidentId:'inc-1'};
  h.append(event(1),t);h.append(event(2,{observedAt:now+86400000}));h.append(event(3));h.append(event(4,{observedAt:now+86400000}));
  expect(h.publicationBatch(3)).toEqual({events:[event(1),event(3)],transitions:[t]});
  h.acknowledge(['e-1','e-3'],'hash');expect(h.publicationBatch(1).events.map(e=>e.sequence)).toEqual([2]);
  h.append(event(5));h.append(event(6));h.append(event(7));expect(h.publicationBatch(1).events.map(e=>e.sequence)).toEqual([4]);
 });
 it('resumes exact aggregate query with snapshot coverage while incoming records change',()=>{
  const h=createSessionHistory({capacity:100}),events=Array.from({length:100},(_,i)=>event(i+1,{observedAt:now+i*60000,moduleId:i%2?'weather':'main',durationMs:i,outcome:i%3?'success':'failed'}));
  events.forEach(e=>h.append(e));const q={from:now+60000,to:now+90*60000,period:'hour',moduleId:'main'};
  const job=h.createAggregateJob(q);expect(job.step(5)).toBe(false);h.append(event(101));
  while(!job.step(7)){/* drain the bounded aggregate cursor */}
  const expected=aggregateDelta(events.filter(e=>e.observedAt>=q.from&&e.observedAt<=q.to&&e.moduleId==='main')).filter(x=>x.period==='hour').sort((a,b)=>b.bucketAt-a.bucketAt);
  expect(job.result()).toMatchObject({rows:expected,truncated:false});expect(h.aggregates(q).truncated).toBe(true);
 });
 it('validates each override independently and applies profile revision without production reload',()=>{
  const p=resolveSmartPolicy({mobile:true,overrides:{maxMs:3,busyBatch:0,publicationIntervalMs:45000},revision:7});
  expect(p).toMatchObject({maxMs:3,busyBatch:8,publicationIntervalMs:45000,revision:7,invalid:['busyBatch']});
  const a=createAdaptiveBudget({mobile:true});a.configure('conservative',{maxMs:1,cooldownMs:300},8);expect(a.grant(10).budgetMs).toBe(1);expect(a.snapshot()).toMatchObject({revision:8,cooldownMs:300});
 });
 it('settles a combined volatile ACK once without claiming durable persistence',()=>{
  const w={postMessage:()=>{},terminate:()=>{}},status=[];const d=createDispatch({createWorker:()=>w,onStatus:s=>status.push(s)});
  d.submit(event(1));d.flush();const before=status.length;w.onmessage({data:{type:'ack',batchId:1,pending:0,volatileAccepted:true}});
  expect(d.status()).toMatchObject({unsettled:0,inFlight:0,persistenceAvailable:null});expect(status.length-before).toBe(1);d.close();
 });
 it('reuses prepared content identity after a lost write response and renews grants for network phases',async()=>{
  let stored=null,puts=0,prepared=null;const phases=[],commits=[];
  const fetcher=async(url,init)=>{
   if(url.endsWith('/private-history'))return new Response(JSON.stringify({private:true,id:17,default_branch:'main'}));
   if(init.method==='PUT'){puts++;stored=JSON.parse(Buffer.from(JSON.parse(init.body).content,'base64').toString('utf8'));throw Error('lost response');}
   return new Response(JSON.stringify(stored||{}),{status:stored?200:404});
  };
  const gh=createGitHubHistory({fetcher});await gh.connect({repo:'owner/private-history',token:'example-token'});
  const options={cpu:async fn=>{phases.push('cpu');return fn();},network:async fn=>{phases.push('network');return fn();},onPrepared:p=>{prepared=p;}};
  await expect(gh.publish([event(1)],undefined,[],c=>commits.push(c),options)).rejects.toThrow('lost response');
  expect(puts).toBe(1);expect(commits).toHaveLength(0);expect(prepared.hash).toHaveLength(64);expect(phases.filter(x=>x==='network')).toHaveLength(2);
  const result=await gh.publish([event(1)],undefined,[],c=>commits.push(c),{...options,prepared});
  expect(puts).toBe(1);expect(result.id).toBe(prepared.hash);expect(commits).toEqual([result]);
 });
 it('rejects a replaced repository identity before any write',async()=>{
  let id=10,puts=0;const gh=createGitHubHistory({fetcher:async(url,init)=>{if(init.method==='PUT')puts++;return new Response(JSON.stringify({private:true,id,default_branch:'main'}));}});
  await gh.connect({repo:'owner/private-history',token:'example-token'});id=11;
  await expect(gh.publish([event(1)])).rejects.toThrow('GITHUB_TARGET_CHANGED');expect(puts).toBe(0);
 });
});
