import {describe,it,expect} from 'vitest';
import {foldRetentionPrefix,validRetentionPrefix} from './retentionPrefix.js';
const first={sessionId:'s',ordinal:1,hash:'a'.repeat(64),previousHash:null,reason:'retention',createdAt:100};
describe('retention prefix declarations',()=>{
 it('folds contiguous anchors and preserves boundary hash',()=>{const p=foldRetentionPrefix(null,first);const next=foldRetentionPrefix(p,{...first,ordinal:2,hash:'b'.repeat(64),previousHash:first.hash,reason:'budget'});expect(next).toMatchObject({lastOrdinal:2,prunedCount:2,lastHash:'b'.repeat(64),reasons:{retention:1,budget:1}});expect(validRetentionPrefix(next,{sessionId:'s',ordinal:2})).toBe(true);});
 it('does not bridge a gap or a mismatched hash',()=>{const p=foldRetentionPrefix(null,first);expect(foldRetentionPrefix(p,{...first,ordinal:3,previousHash:first.hash})).toBeNull();expect(foldRetentionPrefix(p,{...first,ordinal:2,previousHash:'c'.repeat(64)})).toBeNull();expect(validRetentionPrefix(p,{sessionId:'other',ordinal:1})).toBe(false);});
});
