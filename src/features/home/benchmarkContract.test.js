import {expect,it} from 'vitest';
import {fixtureTimezone,numericMedian,assessComparison} from '../../../scripts/observabilityBenchmarkContract.mjs';
it('preserves the real fixture instant and selects daytime and urgent local segments at every UTC hour',()=>{
 for(let hour=0;hour<24;hour++){
  const stamp=Date.UTC(2026,11,7,hour,32,12);
  for(const target of [12,2]){
   const actual=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:fixtureTimezone(stamp,target)}).format(stamp);
   expect(Number(actual)).toBe(target);
  }
 }
});
it('does not treat baseline-only failure as candidate regression, but preserves failure evidence',()=>{
 const viewport={width:390},rep=1;
 const expected=['baseline','off','summary','detailed','full'].map(mode=>({viewport,rep,mode}));
 const results=expected.map(row=>({...row,nav:[],errors:row.mode==='baseline'?['Data readiness /insight not observed']:[]}));
 const assessment=assessComparison(results,expected);
 expect(assessment.status).toBe('inconclusive-baseline');expect(assessment.exitCode).toBe(0);
 expect(assessment.failures.baseline).toHaveLength(1);expect(assessment.failures.candidate).toHaveLength(0);
 results[1].errors=['Data readiness /insight not observed'];
 expect(assessComparison(results,expected)).toMatchObject({status:'candidate-failure',exitCode:1});
 expect(assessComparison(results.slice(1),expected)).toMatchObject({status:'incomplete-or-invalid',exitCode:1});
 expect(assessComparison([...results,results[0]],expected)).toMatchObject({status:'incomplete-or-invalid',exitCode:1});
});
it('computes a true median for even sample counts',()=>{
 expect(numericMedian([1,4,2,3])).toBe(2.5);expect(numericMedian([1,9,3])).toBe(3);expect(numericMedian([])).toBeNull();
});
