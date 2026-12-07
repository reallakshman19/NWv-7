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
