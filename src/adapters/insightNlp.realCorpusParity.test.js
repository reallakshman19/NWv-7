import {it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {extractLocalStorySignals,extractLocalEntities,extractLocalVerbs} from './nlpAdapter.js';
import {getInsightSnapshotSignals,enrichRawStoryWithSnapshotSignals} from './insightSnapshotSignalAdapter.js';
it.runIf(Boolean(process.env.NW_BASELINE_ROOT))('preserves collector transport metadata and every NLP signal against pinned Main',async()=>{
 const root=process.env.NW_BASELINE_ROOT;
 const nlp=await import(/* @vite-ignore */ path.resolve(root,'src/adapters/nlpAdapter.js'));
 const signals=await import(/* @vite-ignore */ path.resolve(root,'src/adapters/insightSnapshotSignalAdapter.js'));
 const snapshot=JSON.parse(await readFile('benchmarks/corpora/insight_2026-06-23/snapshot.json','utf8'));
 expect(snapshot.stories.length).toBe(678);
 const texts=snapshot.stories.map(row=>`${row.title||''} ${row.summary||row.description||''}`.trim());
 texts.push('Dr Meera Rao, RBI and New Delhi reviewed Acme Pay Pro. $ACME fell 4 percent. announced_foo unannounced 12announced announced12', 'Tamil Nadu: வெள்ளம், Muscat and Oman', 'UPPERCASE ANNOUNCED; approved/approved and launches');
 const run=async(candidate)=>{
  const start=performance.now();
  const transport=snapshot.stories.map(row=>(candidate?enrichRawStoryWithSnapshotSignals:signals.enrichRawStoryWithSnapshotSignals)(row,snapshot));
  const normalized=transport.map(row=>(candidate?getInsightSnapshotSignals:signals.getInsightSnapshotSignals)(row));
  const live=await Promise.all(texts.map(text=>candidate?extractLocalStorySignals(text):Promise.all([nlp.extractEntities(text),nlp.extractKeywords(text),nlp.extractVerbs(text),nlp.extractNumbers(text)])));
  return {result:{transport,normalized,live},ms:performance.now()-start};
 };
 const a=await run(false),b=await run(true);
 expect(b.result).toEqual(a.result);
 for(const text of texts.slice(-3)){expect(extractLocalEntities(text)).toEqual(nlp.extractLocalEntities(text));expect(extractLocalVerbs(text)).toEqual(nlp.extractLocalVerbs(text));}
 console.log('REAL_NLP_SIGNAL_PARITY '+JSON.stringify({snapshotRows:snapshot.stories.length,liveTexts:texts.length,baselineMs:a.ms,candidateMs:b.ms}));
},120000);
