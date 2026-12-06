import {describe,it,expect} from 'vitest';
import {reconcilePortfolioRecords,reconcileSavedKeys,runMarketWrite} from './localRecordReconciliation.js';
const portfolio=(id,transactions=[])=>({id,name:id,transactions,manualPriceMarks:{}});
const state=(portfolios,revision=1)=>({version:1,revision,activePortfolioId:'a',portfolios});
describe('Market local record ownership',()=>{
 it('combines independent transactions without resurrecting deleted records',()=>{
  const a={id:'old',quantity:1},b={id:'local',quantity:2},c={id:'remote',quantity:3};
  const base=state([portfolio('a',[a])]);
  const local=state([portfolio('a',[b])],2),remote=state([portfolio('a',[a,c])],2);
  expect(reconcilePortfolioRecords(base,local,remote).portfolios[0].transactions.map(x=>x.id)).toEqual(['remote','local']);
 });
 it('does not silently resolve different edits to the same transaction',()=>{
  const base=state([portfolio('a',[{id:'same',quantity:1}])]);
  expect(()=>reconcilePortfolioRecords(base,state([portfolio('a',[{id:'same',quantity:2}])]),state([portfolio('a',[{id:'same',quantity:3}])]))).toThrow('Concurrent edit');
 });
 it('combines independent portfolios and watchlist additions and removals',()=>{
  expect(reconcilePortfolioRecords(state([portfolio('a')]),state([portfolio('a'),portfolio('b')]),state([portfolio('a'),portfolio('c')])).portfolios.map(x=>x.id)).toEqual(['a','c','b']);
  expect(reconcileSavedKeys(['A','B'],['B','C'],['A','B','D'],12)).toEqual(['B','D','C']);
  expect(()=>reconcileSavedKeys(['A','B','C'],['B','A','C'],['A','C','B'],12)).toThrow('order');
  expect(()=>reconcileSavedKeys([],['A'],['B'],1)).toThrow('capacity');
 });
});

// Web Locks is supplied by the browser; this test checks the ownership boundary
// preserves results and never replays a mutation after its callback throws.
it('uses a single exclusive local owner and does not replay a failed callback',async()=>{
 let count=0;
 const locks={request:(name,options,fn)=>{expect(name).toBe('market-local:ledger');expect(options.mode).toBe('exclusive');return Promise.resolve().then(fn);}};
 expect(await runMarketWrite('ledger',()=>++count,locks)).toBe(1);
 expect(await runMarketWrite('ledger',()=>{count++;throw Error('write error');},locks)).toMatchObject({ok:false});
 expect(count).toBe(2);
});
