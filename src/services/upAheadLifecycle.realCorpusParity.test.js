import {it,expect,vi} from 'vitest';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {mergeUpAheadItems,sameUpAheadOccurrence,sameUpAheadDisplayOccurrence} from './upAheadLifecycle.js';

it.runIf(Boolean(process.env.NW_BASELINE_ROOT))('preserves complete real Up Ahead active/pending lifecycle output against Main',async()=>{
 const root=process.env.NW_BASELINE_ROOT;
 const baseline=await import(/* @vite-ignore */ path.resolve(root,'src/services/upAheadLifecycle.js'));
 const bytes=await readFile(path.resolve(root,'public/data/up_ahead.json'));
 const snapshot=JSON.parse(bytes);
 console.log('UPAHEAD_CORPUS_IDENTITY '+JSON.stringify({sha256:createHash('sha256').update(bytes).digest('hex'),fetchedAt:snapshot.fetchedAt,contentHash:snapshot.contentHash,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,offset:new Date(Number(snapshot.fetchedAt)).getTimezoneOffset()}));
 const rows=[...snapshot.items,...snapshot.pendingItems];
 expect(rows.length).toBeGreaterThan(50);
 const clock=vi.spyOn(Date,'now').mockReturnValue(Number(snapshot.fetchedAt));
 try{
  const timings=[];
  for(const [label,input] of [['published',rows],['reverse',[...rows].reverse()],['repeat-acquisition',[...rows,...rows.map(x=>({...x}))]]]){
   for(const preferEventCategory of [false,true]){
    const run=engine=>{const copy=structuredClone(input),start=performance.now();const result=engine(copy,{preferEventCategory});return {result,ms:performance.now()-start};};
    const a=run(baseline.mergeUpAheadItems),b=run(mergeUpAheadItems);
    expect(b.result).toEqual(a.result);
    timings.push({label,preferEventCategory,input:input.length,retained:b.result.length,baselineMs:a.ms,candidateMs:b.ms});
   }
  }
  for(const a of rows)for(const b of rows){
   expect(sameUpAheadOccurrence(a,b)).toBe(baseline.sameUpAheadOccurrence(a,b));
   expect(sameUpAheadDisplayOccurrence(a,b)).toBe(baseline.sameUpAheadDisplayOccurrence(a,b));
  }
  console.log('REAL_UPAHEAD_LIFECYCLE_PARITY '+JSON.stringify(timings));
 }finally{clock.mockRestore();}
},120000);

it('does not reuse features across standalone calls after source mutation',()=>{
 const a={id:'shared',title:'Public programme',category:'events',eventDateKey:'2026-12-08',city:'muscat'};
 const b={...a};
 expect(sameUpAheadOccurrence(a,b)).toBe(true);
 b.eventDateKey='2026-12-09';
 expect(sameUpAheadOccurrence(a,b)).toBe(false);
 b.eventDateKey=a.eventDateKey;b.sessionId='evening';a.sessionId='morning';
 expect(sameUpAheadDisplayOccurrence(a,b)).toBe(false);
});
