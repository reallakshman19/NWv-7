import {describe,it,expect} from 'vitest';
import {normalizeRetention,retentionOptions,DEFAULT_RETENTION} from './retentionPolicy.js';
describe('local journal policy',()=>{
it('keeps current defaults',()=>expect(normalizeRetention()).toEqual(DEFAULT_RETENTION));
it('clamps configured limits and target to hard cap',()=>expect(normalizeRetention({days:90,targetMiB:90,hardMiB:20})).toEqual({days:30,targetMiB:20,hardMiB:20}));
it('normalizes invalid input without blocking application',()=>expect(retentionOptions({days:'',targetMiB:-5,hardMiB:'bad'})).toEqual({retentionMs:604800000,targetBytes:5242880,hardBytes:104857600}));
});
