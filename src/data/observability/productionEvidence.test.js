import {describe,it,expect} from 'vitest';
import policy from '../../config/retailOfferSources.json';
import {retailEvidence} from './retailEvidence.js';
import {breakingProducerEvidence,breakingBannerEvidence} from './breakingEvidence.js';
import {createEmergencyHealth} from './emergencyHealth.js';
import {applyReceipt,getProjection} from './projection.js';
import {normalizeReceipt} from './contracts.js';
import {createPeerActivity} from './peerActivity.js';
const now=1796632596742;
describe('production evidence and recovery',()=>{
 it('separates actual configured channels, retained content and limited listing empty',()=>{
  const snapshot={fetchedAt:now,items:[{retailerId:'amazon-in',channel:'online',checkedAt:now}],flyers:[],retailers:{
   'amazon-in':{status:'ok',offers:1,checkedAt:now,lastSuccessAt:now},
   'hypermax-oman':{status:'unavailable',offers:0,checkedAt:now,error:'HTTP_403'},
   'extra-oman':{channels:{offline:{status:'empty',offers:0,checkedAt:now,limitedListing:true}}}
  }};
  const e=retailEvidence(snapshot,policy,now);
  expect(e.channels).toHaveLength(10);expect(e.channels.find(x=>x.scopeId==='amazon-in:online')).toMatchObject({outcome:'success',coverage:'full'});
  expect(e.channels.find(x=>x.scopeId==='hypermax-oman:online')).toMatchObject({outcome:'failed',metrics:{httpStatus:403}});
  expect(e.channels.find(x=>x.scopeId==='extra-oman:offline')).toMatchObject({outcome:'unknown',coverage:'unknown'});
  expect(e.aggregate).toMatchObject({outcome:'partial',usable:true,metrics:{expectedCount:10,successfulCount:1}});
 });
 it('never attributes client fallback to producer success or equates limited feed coverage with healthy empty',()=>{
  const base={scanStatus:'failed',scan:{attemptedAt:now,expectedFeeds:13,successfulFeeds:0},producerAgeState:'current',items:[],producerTimestamp:now};
  expect(breakingProducerEvidence({...base,fallback:[{}]},now)).toMatchObject({outcome:'failed',usable:false});
  expect(breakingProducerEvidence({...base,scanStatus:'success',scan:{...base.scan,successfulFeeds:12}},now)).toMatchObject({outcome:'partial',coverage:'partial'});
  expect(breakingProducerEvidence({...base,scanStatus:'success',scan:{...base.scan,successfulFeeds:13}},now)).toMatchObject({outcome:'empty',usable:true,coverage:'full'});
 });
 it('captures same-count banner replacement without storing headline or URL',()=>{
  const a=breakingBannerEvidence([{id:'a',title:'example headline',publishedAt:now}]),b=breakingBannerEvidence([{id:'b',publishedAt:now}]);
  expect(a.identity===b.identity).toBe(false);expect(JSON.stringify(a).includes('example headline')).toBe(false);
  expect(breakingBannerEvidence([]).receipt).toMatchObject({outcome:'empty',usable:null,coverage:'unknown'});
 });
 it('restores actual first/latest unresolved incident identity, never creates recovery on unknown or cache',()=>{
  const h=createEmergencyHealth({clock:()=>now});let seq=0;
  const make=extra=>normalizeReceipt({moduleId:'sections',operation:'dataset-load',scopeId:'default',outcome:'failed',usable:false,coverage:'none',reasonCodes:['FEED-01'],...extra},{sessionId:'s',eventId:'e'+(++seq),sequence:seq,observedAt:now+seq});
  h.observe(make({}));h.observe(make({}));h.observe(make({}));
  const seeds=h.recoverySeeds(),states=new Map();expect(seeds.map(x=>x.eventId)).toEqual(['e1','e3']);seeds.forEach(x=>applyReceipt(states,x));
  expect(getProjection(states,now+4).modules.sections.incident.id).toBe('inc-e1');
  h.observe(make({outcome:'success',usable:true,coverage:'full',delivery:'cache',producerTimestamp:now,reasonCodes:[]}));expect(h.recoverySeeds()).toHaveLength(2);
  h.observe(make({outcome:'success',usable:true,coverage:'full',delivery:'primary',producerTimestamp:now,reasonCodes:[]}));expect(h.recoverySeeds()).toHaveLength(0);
 });
 it('does not extend a delayed peer heartbeat, and rejects reordered state after release',()=>{
  let clock=1000,receive;const channel={postMessage:()=>{},addEventListener:(_,cb)=>{receive=cb},removeEventListener:()=>{},close:()=>{}};
  const peer=createPeerActivity({channel,clock:()=>clock,ttl:15000,schedule:()=>1,cancel:()=>{},id:'local'});
  const send=(sequence,sentAt,busy)=>receive({data:{id:'remote',type:'state',sequence,sentAt,busy,network:false}});
  send(1,clock,true);expect(peer.combined().peerBusy).toBe(true);
  send(3,clock,false);send(2,clock,true);expect(peer.combined().peerBusy).toBe(false);
  clock=20000;send(4,1000,true);expect(peer.combined().peerBusy).toBe(false);
  send(5,clock,true);expect(peer.combined().peerBusy).toBe(true);clock+=15000;expect(peer.combined().peerBusy).toBe(false);peer.close();
 });
});
