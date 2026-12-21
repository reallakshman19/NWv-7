// Designed arithmetic controls, not observed market prices or actual trades.
// Expected values are literal hand calculations. Source-priced replay remains separate.
import {describe,it,expect} from 'vitest';
import {findNewOversell,normalizePortfolioEvent,replayAccountEvents} from './portfolioEvents.js';
import {validateTransactionInputs,replayPortfolio} from './portfolioAccounting.js';
import {replayPortfolioAsOf} from './portfolioValuation.js';
import {buildPortfolioCashFlows} from './portfolioCashFlows.js';
import {calculateFifoLots} from './portfolioResearch.js';
import {decodeAccountBackup,encodeAccountBackup} from './portfolioUnifiedBackup.js';
import {holdingIdentity,normalizeListingIdentity} from './listingIdentity.js';
const key='NSE:IRCONTROL',day='2026-12-18',first='2026-12-16',second='2026-12-17';
const trade=(id,type,date,quantity,price,fee=0,extra={})=>({id,type,date,instrumentKey:key,quantity,price,fee,sequenceIndex:1,...extra});
const event=(id,type,date,amount,sequenceIndex=0,extra={})=>({id,type,date,amount,sequenceIndex,...extra});
const deposit=event('funding','DEPOSIT',first,10000);
const t1=trade('b1','BUY',first,10,100,2),t2=trade('b2','BUY',second,10,200,3),sell=trade('s1','SELL',day,12,300,4);
const marks={[key]:{price:250,asOfDate:day}};
const replay=(tx=[t1,t2,sell],events=[deposit],m=marks,date=day)=>replayAccountEvents(tx,events,m,date);
describe('M04E designed account/identity falsifiers',()=>{
  it('C1 FIFO relief consumes old lots rather than proportional average',()=>{
    const r=replay();expect(r.complete).toBe(true);expect(r.cash).toBeCloseTo(10591,8);
    expect(r.positions[0].units).toBe(8);expect(r.positions[0].basis).toBeCloseTo(1602.4,8);
    expect(r.realized).toBeCloseTo(2193.4,8);expect(r.unrealized).toBeCloseTo(397.6,8);expect(r.total).toBeCloseTo(12591,8);
    expect(r.positions[0].lots.map(l=>l.id)).toEqual(['b2']);
    expect(calculateFifoLots([t1,t2,sell],day)[0].realized).toBeCloseTo(2193.4,8);
  });
  it('matches the sealed partial-sale basis in both trade views and account replay',()=>{
    const tx=[trade('first','BUY',first,10,10,2),trade('second','BUY',second,4,20,4),trade('sale','SELL',day,12,30,3)];
    const expected={totalRemainingCostBasis:42,totalRealizedPnL:213};
    expect(replayPortfolio(tx)).toMatchObject(expected);
    expect(replayPortfolioAsOf(tx,{},day,day)).toMatchObject(expected);
    expect(replay(tx,[{...deposit,amount:1000}],{})).toMatchObject({
      cash:1171,realized:213,positions:[{units:2,basis:42}]
    });
  });
  it('rejects explicit foreign currency and quantities outside supported precision',()=>{
    expect(()=>normalizePortfolioEvent({...deposit,currency:'USD'})).toThrow('INR');
    expect(validateTransactionInputs({...t1,currency:'USD'}).ok).toBe(false);
    const fund={...t1,instrumentKey:'FUND:122639'};
    expect(validateTransactionInputs({...fund,quantity:'0.30000003'}).ok).toBe(false);
    expect(validateTransactionInputs({...fund,quantity:'0.30000000000000001'}).ok).toBe(false);
    expect(validateTransactionInputs({...fund,quantity:'0.3000'}).sanitized.quantity).toBe(0.3);
  });
  it('checks account events before posting and permits repairs of existing oversells',()=>{
    const bonus=event('bonus','BONUS',second,null,0,{instrumentKey:key,numerator:1,denominator:1});
    expect(findNewOversell([t1],[t1,sell],[bonus])).toBe(null);
    expect(findNewOversell([t1,sell],[t1,sell],[bonus],[])).toMatchObject({id:sell.id,available:10});
    expect(findNewOversell([t1,sell],[t1,{...sell,quantity:11}])).toBe(null);
  });
  it('C2 repeated event ID across dates is not applied twice',()=>{
    const r=replay([], [deposit,{...deposit,date:second}],{});expect(r.complete).toBe(false);
    expect(r.cash).toBe(10000);expect(r.warnings.join(' ')).toContain('Duplicate ledger record ID');
  });
  it('C3 repeated trade ID cannot add holdings or spend cash twice',()=>{
    const r=replay([t1,{...t1,date:second}]);expect(r.complete).toBe(false);expect(r.positions[0].units).toBe(10);expect(r.cash).toBe(8998);
    expect(replayPortfolio([t1,t1]).hasInvalidLedger).toBe(true);
  });
  it('C4 null fee is unknown while explicit zero is known',()=>{
    expect(validateTransactionInputs({...t1,fee:''}).sanitized.fee).toBe(null);
    expect(validateTransactionInputs({...t1,fee:0}).sanitized.fee).toBe(0);
    const tx={...t1,fee:null};const r=replay([tx]);expect(r.complete).toBe(false);expect(r.cash).toBe(null);expect(r.positions[0].basis).toBe(null);
    expect(replayPortfolio([tx],marks).totalRemainingCostBasis).toBe(null);
    expect(buildPortfolioCashFlows([tx],marks).errorCode).toBe('UNKNOWN_FEES');
  });
  it('C5 no future trades/marks when valuing earlier date',()=>{
    const r=replay(undefined,undefined,{[key]:{price:200,asOfDate:second}},second);
    expect(r.positions[0].units).toBe(20);expect(r.cash).toBe(6995);expect(r.total).toBe(10995);
    expect(replay(undefined,undefined,marks,second).total).toBe(null);
  });
  it('C6 oversell and cash deficit cannot yield a completed account',()=>{
    expect(replay([t1,{...sell,quantity:11}]).complete).toBe(false);
    expect(replay([t1],[{...deposit,amount:100}]).complete).toBe(false);
  });
  it('C7 share bonus preserves acquisition basis and FIFO chronology',()=>{
    const r=replay([t1,sell],[deposit,event('bonus','BONUS',second,null,0,{instrumentKey:key,numerator:1,denominator:1})]);
    expect(r.positions[0].units).toBe(8);expect(r.positions[0].basis).toBeCloseTo(0,8);
    expect(r.realized).toBeCloseTo(2594,8); // proceeds 3596 - 1002; bonus is new zero-consideration lot
  });
  it('G1 cash-only deposit/withdrawal exact paise, backup roundtrip',()=>{
    const es=[{...deposit,amount:1000},event('w','WITHDRAWAL',second,125.5)];
    const backup=encodeAccountBackup({name:'Designed arithmetic control',transactions:[],manualPriceMarks:{}},es);
    expect(replay([],decodeAccountBackup(backup).events,{}).cash).toBe(874.5);
    expect(()=>decodeAccountBackup(encodeAccountBackup({name:'Control',transactions:[],manualPriceMarks:{}},[...es,es[1]]))).toThrow('Repeated');
  });
  it('G2 conflicting exact identity or legacy listing cannot claim same source mark',()=>{
    // Structural identifiers only: deliberately constructed adverse control, not market catalogue.
    const a=normalizeListingIdentity({key,id:'controlA',series:'EQ',securityId:'1',isins:['ZZ0000000001']},key);
    const b=normalizeListingIdentity({...a,id:'controlB',securityId:'2'},key);
    const txA={...t1,listingIdentity:a},txB={...t2,listingIdentity:b};
    expect(holdingIdentity([txA],key,day).identity).toEqual(a);
    expect(holdingIdentity([txA,t2],key,day).identity).toBe(null);
    expect(holdingIdentity([txA,txB],key,day).identity).toBe(null);
    expect(replay([txA,txB]).complete).toBe(false);
    expect(()=>normalizeListingIdentity({...a,key:'BSE:1'},key)).toThrow();
  });
});
