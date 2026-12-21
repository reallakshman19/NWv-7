// Structural controls only: deliberately constructed identity metadata, no price feed.
import {describe,it,expect} from 'vitest';
import {normalizeListingIdentity,exactListingIdentity,listingFingerprint,listingFromCatalogue,holdingIdentity} from './listingIdentity.js';
import {validateTransactionInputs} from './portfolioAccounting.js';
import {validLocalSourceMark,hasVerifiedLocalSourceMark} from './localSourceMark.js';
const key='NSE:IRCONTROL',date='2026-12-18';
const identity=normalizeListingIdentity({key,id:key+':EQ',series:'EQ',securityId:'1',isins:['ZZ0000000001']},key);
const trade={id:'designed-control',type:'BUY',date,instrumentKey:key,quantity:1,price:1,fee:0,listingIdentity:identity};
describe('M01F exact-listing boundary controls (not source claims)',()=>{
  it('C1 wrong venue is not inferred from an identical ISIN',()=>expect(()=>normalizeListingIdentity(identity,'BSE:1')).toThrow());
  it('C2 wrong numeric BSE security ID rejected',()=>expect(()=>normalizeListingIdentity({key:'BSE:1',id:'BSE:1:A',series:'A',securityId:'2',isins:identity.isins},'BSE:1')).toThrow());
  it('C3 fund scheme cannot carry exchange security ID',()=>expect(()=>normalizeListingIdentity({key:'FUND:000',id:'FUND:000',series:null,securityId:'1',isins:[]},'FUND:000')).toThrow());
  it('C4 same code differing security/series cannot qualify a shared holding',()=>{
    const altered={...trade,id:'altered',listingIdentity:{...identity,series:'BE',securityId:'2'}};
    expect(holdingIdentity([trade,altered],key,date).reason).toContain('Conflicting');
  });
  it('C5 missing listing field or legacy trade is not an exact source match',()=>{
    expect(exactListingIdentity({...identity,securityId:null})).toBe(false);
    expect(holdingIdentity([trade,{...trade,id:'legacy',listingIdentity:null}],key,date).identity).toBe(null);
  });
  it('C6 fabricated metadata cannot qualify as a verified local mark',()=>{
    expect(validLocalSourceMark({kind:'EXCHANGE_EOD_LOCAL',key,date,price:1,identityFingerprint:listingFingerprint(identity)},key,1,date,[trade])).toBe(false);
    expect(hasVerifiedLocalSourceMark({})).toBe(false);
  });
  it('G1 selected catalogue metadata persists through validation without changing base key',()=>{
    const selected=listingFromCatalogue({key,id:identity.id,series:identity.series,securityId:identity.securityId,isins:identity.isins});
    expect(validateTransactionInputs({...trade,listingIdentity:selected}).sanitized.listingIdentity).toEqual(identity);
    expect(validateTransactionInputs(trade).sanitized.instrumentKey).toBe(key);
  });
  it('G2 valuation cut does not bind later unrelated identity',()=>{
    const later={...trade,id:'later',date:'2026-12-19',listingIdentity:{...identity,securityId:'2'}};
    expect(holdingIdentity([trade,later],key,date).identity).toEqual(identity);
  });
});
