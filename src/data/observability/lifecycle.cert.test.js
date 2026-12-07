import {describe,it,expect} from 'vitest';
import {normalizeReceipt} from './contracts.js';
import {CATALOG} from './catalog.js';
import {reduceLifecycle,projectLifecycle,resolvePageHealth} from './lifecycle.js';
const receipt=(outcome,over={})=>normalizeReceipt({moduleId:'sections',operation:'acquire',stage:'acquisition',traceId:'t',spanId:'s',outcome,...over},{sessionId:'test',sequence:over.seq||1,eventId:'e'+(over.seq||1),observedAt:over.at||1000});
describe('production lifecycle',()=>{
 it('keeps private payloads out of receipts',()=>{const e=receipt('success',{message:'private',url:'https://private',metrics:{inputCount:3,query:'secret'},providerId:'https://private'});expect(e).not.toHaveProperty('message');expect(e.providerId).toBeNull();expect(e.metrics).toEqual({inputCount:3});});
 it('classifies unknown and valid empty independently',()=>{expect(projectLifecycle(null,'sections',2000).severity).toBe('unknown');const s=reduceLifecycle(null,receipt('empty',{usable:true,coverage:'full',producerTimestamp:1000}));expect(projectLifecycle(s,'sections',2000).severity).toBe('healthy');});
 it('does not infer permanent death from repeated failures',()=>{let s;for(let i=1;i<=3;i++)s=reduceLifecycle(s,receipt('failed',{seq:i,at:i*1000,usable:false}));const p=projectLifecycle(s,'sections',5000);expect(p.severity).toBe('critical');expect(p.phase).toBe('unavailable');expect(s.retired).toBe(false);});
 it('does not hide fault during recovery',()=>{const f=reduceLifecycle(null,receipt('failed',{usable:false}));const s=reduceLifecycle(f,receipt('started',{seq:2,at:2000}));expect(projectLifecycle(s,'sections',3000)).toMatchObject({severity:'critical',activity:true});});
 it('keeps equivalent fallback degraded, then recovers on primary',()=>{let s=reduceLifecycle(null,receipt('partial',{usable:true,coverage:'full',delivery:'fallback'}));expect(projectLifecycle(s,'sections',2000).severity).toBe('degraded');s=reduceLifecycle(s,receipt('success',{seq:2,at:2000,usable:true,delivery:'primary',producerTimestamp:2000}));expect(projectLifecycle(s,'sections',3000).severity).toBe('healthy');expect(s.incident.state).toBe('recovered');});
 it('requires actual schedule evidence for overdue',()=>{const s=reduceLifecycle(null,receipt('success',{usable:true,producerTimestamp:1000}));expect(projectLifecycle(s,'sections',120000,{expectedIntervalMs:60000},false).overdue).toBe(false);expect(projectLifecycle(s,'sections',120000,{expectedIntervalMs:60000},true).overdue).toBe(true);});
 it('ignores superseded completions',()=>{let s=reduceLifecycle(null,receipt('success',{usable:true,producerTimestamp:1000}));s=reduceLifecycle(s,receipt('superseded',{usable:false,at:2000,seq:2}));expect(s.usable).toBe(true);});
 it('never masks critical with optional success',()=>{expect(resolvePageHealth('up-ahead',{civic:{severity:'critical'},upAhead:{severity:'healthy'},alerts:{severity:'healthy'},offers:{severity:'healthy'}}).severity).toBe('critical');});
 it('catalog has stable unique codes',()=>{expect(Object.keys(CATALOG).length).toBe(118);expect(CATALOG['FEED-05'].name).toBe('RETIRED');});
});

describe('operation expiry and recovery time',()=>{
 it('does not leave a forgotten started receipt running forever',()=>{const s=reduceLifecycle(null,{moduleId:'main',outcome:'started',spanId:'s',observedAt:1000});expect(projectLifecycle(s,'main',121001)).toMatchObject({severity:'unknown',condition:'PROC-05',activity:false});});
 it('does not rewrite the original recovery timestamp on later success',()=>{const e=(t,outcome,usable)=>({moduleId:'main',outcome,usable,spanId:'s',eventId:'e'+t,observedAt:t,producerTimestamp:t});let s=reduceLifecycle(null,e(1000,'failed',false));s=reduceLifecycle(s,e(2000,'success',true));s=reduceLifecycle(s,e(3000,'success',true));expect(s.incident.recoveredAt).toBe(2000);});
});
