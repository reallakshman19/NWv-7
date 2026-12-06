import assert from 'node:assert/strict';
import {test} from 'node:test';
import {reconcileSavedKeys,reconcilePortfolioRecords} from '../src/market/contracts/localRecordReconciliation.js';
test('mixed scope cannot overwrite a competing portfolio transaction',()=>{
 const p=quantity=>({id:'a',name:'A',transactions:[{id:'t',quantity}],manualPriceMarks:{}});
 const state=quantity=>({version:1,revision:1,activePortfolioId:'a',portfolios:[p(quantity)]});
 assert.throws(()=>reconcilePortfolioRecords(state(1),state(2),state(3)),/Concurrent edit/);
});
test('saved list preserves removals and does not exceed capacity',()=>{
 assert.deepEqual(reconcileSavedKeys(['A','B'],['B'],['A','B','C'],12),['B','C']);
 assert.throws(()=>reconcileSavedKeys([],['A'],['B'],1),/capacity/);
});
