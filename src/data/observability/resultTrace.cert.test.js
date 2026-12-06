import {describe,it,expect} from 'vitest';
import {linkResult,resultTrace,inheritResultTrace} from './resultTrace.js';
describe('explicit result ownership',()=>{
 it('links frozen envelopes and known projections without changing payloads',()=>{const source=Object.freeze({ok:true}),projection={ok:true};linkResult(source,{traceId:'t',runId:'r',spanId:'s'});inheritResultTrace(projection,source);expect(resultTrace(projection)).toEqual({traceId:'t',runId:'r',parentSpanId:'s'});expect(source).toEqual({ok:true});});
 it('never correlates an unrelated result just because its payload is identical',()=>{const a={ok:true},b={ok:true};linkResult(a,{traceId:'t',spanId:'s'});expect(resultTrace(b)).toBeNull();});
});
