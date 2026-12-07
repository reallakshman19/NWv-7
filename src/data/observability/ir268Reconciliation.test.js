import {describe,it,expect} from 'vitest';
import {envelopeReceipt} from './envelopeReceipt.js';
import {reduceLifecycle,projectLifecycle} from './lifecycle.js';
import {createEmergencyHealth} from './emergencyHealth.js';
import {createGitHubHistory} from './githubHistory.js';
const now=Date.parse('2026-12-07T10:00:00Z');
const event=(sequence,extra={})=>({moduleId:'sections',operation:'dataset-load',scopeId:'default',sessionId:'s',eventId:'e'+sequence,spanId:'s'+sequence,sequence,observedAt:now,producerTimestamp:now,outcome:'success',usable:true,coverage:'full',delivery:'primary',...extra});
describe('IR268 source authority and emergency recovery',()=>{
 it('does not equate an unverified empty envelope with successful content',()=>{
  expect(envelopeReceipt({ok:true,source:'live',freshness:'fresh',data:[]})).toMatchObject({outcome:'unknown',coverage:'unknown'});
  expect(envelopeReceipt({ok:true,source:'live',freshness:'fresh',data:[1]}).outcome).toBe('success');
 });
 it('requires explicit full coverage for healthy-empty',()=>{
  const p=coverage=>projectLifecycle(reduceLifecycle(null,event(1,{outcome:'empty',coverage})), 'sections',now);
  expect(p('unknown').severity).toBe('unknown');expect(p('full').severity).toBe('healthy');
 });
 it('does not clear a fault with a same-time older receipt, stale clock, cached result or unknown coverage empty',()=>{
  const h=createEmergencyHealth({clock:()=>now});
  h.observe(event(5,{outcome:'failed',usable:false}));
  for(const e of [event(4),event(6,{producerTimestamp:now-48*3600000}),event(7,{delivery:'cache'}),event(8,{outcome:'empty',coverage:'unknown'})]){
   expect(h.observe(e)).toBe(false);expect(h.snapshot().operations).toHaveLength(1);
  }
  expect(h.observe(event(9))).toBe(true);expect(h.snapshot().operations).toHaveLength(0);
 });
 it('invalidates an investigation target on reconnect, including the same repository',async()=>{
  const gh=createGitHubHistory({fetcher:async()=>new Response(JSON.stringify({private:true,default_branch:'main'}))});
  await gh.connect({repo:'owner/private-history',token:'example-token'});const a=gh.connectionRevision();
  gh.disconnect();expect(gh.connectionRevision()).not.toBe(a);
  await gh.connect({repo:'owner/private-history',token:'example-token'});expect(gh.connectionRevision()).not.toBe(a);
  expect(gh.status()).not.toHaveProperty('token');
 });
});

import {isUrgent} from './workerScheduler.js';
import {createSessionHistory} from './sessionHistory.js';
import {createDispatch} from './dispatch.js';
it('prioritizes an authoritative recovery without requiring an idle grant',()=>{expect(isUrgent({outcome:'success',healthPriority:true})).toBe(true);expect(isUrgent({outcome:'success'})).toBe(false);});
it('reports mailbox overflow immediately even with a protected production workload',()=>{let status;const d=createDispatch({createWorker:()=>{throw Error('unexpected worker');},idleHost:{win:{setTimeout,clearTimeout}},onStatus:s=>status=s});d.setWorkload({mode:'busy',cpuAvailable:false});for(let i=1;i<=501;i++)d.submit({sequence:i,outcome:'success'});expect(status.totalDropped).toBe(1);d.close();});
it('keeps search coverage consistent with its immutable observation snapshot',()=>{const h=createSessionHistory({capacity:2});h.append(event(1));h.append(event(2));const job=h.createSearch({to:now});h.append(event(3));while(!job.step()){/* drain the bounded search cursor */}const old=job.result();expect(old.rows).toHaveLength(2);expect(old.indexComplete).toBe(true);expect(old.coverage.evicted).toBe(0);expect(h.search({to:now}).indexComplete).toBe(false);});

it('does not promote an unverified empty cache result to healthy',()=>{const receipt=envelopeReceipt({ok:true,source:'live',freshness:'fresh',data:[],producerTimestamp:now},{servedFrom:'memory-cache'});expect(receipt.usable).toBeNull();expect(projectLifecycle(reduceLifecycle(null,event(10,receipt)),'sections',now).severity).toBe('unknown');expect(projectLifecycle(reduceLifecycle(null,event(11,{outcome:'empty',delivery:'cache',coverage:'unknown'})),'sections',now).severity).toBe('unknown');});
