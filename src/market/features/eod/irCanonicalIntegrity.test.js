// Structural mutation checks on deliberately constructed non-source content.
// These prove the checksum/identity mechanism, not any exchange-report price.
import {describe,it,expect} from 'vitest';
import {sealCanonicalSession,verifyCanonicalSession,assertCanonicalShape} from './eodIntegrity.js';
import {receiptOf} from './eodSession.js';
import {buildSessionIndex,qualifiedBucket,bucketNumber} from './eodIndex.js';
import {parseAmfiNavFile} from '../nav/amfiNavArchive.js';
const date='2026-12-18',key='NSE:IRCONTROL';
const session={id:'NSE|'+date,venue:'NSE',date,digest:'STRUCTURAL_CONTROL_NOT_SOURCE',accepted:1,rows:[{key,date,close:100}]};
describe('M02F integrity adverse controls (no admitted market reports)',()=>{
  it('C1 same-row-count change to canonical content is detected',async()=>{
    const s=await sealCanonicalSession(session),r=receiptOf(s);
    await expect(verifyCanonicalSession({...s,rows:[{...s.rows[0],close:101}]},r)).rejects.toThrow('integrity failed');
  });
  it('C2 wrong receipt digest and date independently rejected',async()=>{
    const s=await sealCanonicalSession(session),r=receiptOf(s);
    expect(()=>assertCanonicalShape(s,{...r,digest:'wrong'})).toThrow();
    expect(()=>assertCanonicalShape(s,{...r,date:'2026-12-17'})).toThrow();
  });
  it('C3 missing observation rejected even with unchanged receipt count',async()=>{
    const s=await sealCanonicalSession(session);await expect(verifyCanonicalSession({...s,rows:[]},receiptOf(s))).rejects.toThrow();
  });
  it('C4 derived shard and self-updated derived checksum cannot override receipt anchor',async()=>{
    const s=await sealCanonicalSession(session),r=receiptOf(s),n=bucketNumber(key),{state,buckets}=buildSessionIndex({...s,rows:[{...s.rows[0],close:101}]});
    expect(qualifiedBucket(r,state,buckets[0],n)).toBe(false);
  });
  it('C5 canonical SHA field mismatch does not qualify',async()=>{
    const s=await sealCanonicalSession(session);await expect(verifyCanonicalSession({...s,canonicalSha256:'changed'},receiptOf(s))).rejects.toThrow();
  });
  it('G1 legacy canonical records not silently upgraded to verified',async()=>{
    expect(await verifyCanonicalSession(session,receiptOf(session))).toBe(false);
  });
  it('G2 valid sealed structural content roundtrip',async()=>{
    const s=await sealCanonicalSession(session);expect(await verifyCanonicalSession(s,receiptOf(s))).toBe(true);
    const {state,buckets}=buildSessionIndex(s);expect(qualifiedBucket(receiptOf(s),state,buckets[0],bucketNumber(key))).toBe(true);
  });
  it('G3 nonreport and AMFI header-only bytes rejected',()=>{
    expect(()=>parseAmfiNavFile('Not an original market report',date)).toThrow('Expected AMFI NAVAll');
    expect(()=>parseAmfiNavFile('Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Net Asset Value;Date\n',date)).toThrow('No eligible');
  });
});
