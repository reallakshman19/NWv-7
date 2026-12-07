import {it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {removeRegionalSectionOverlap} from './regionalSectionPolicy.js';
import {prepareRegionalNewsIdentity,samePreparedRegionalNewsStory} from './newsStoryIdentity.js';
it.runIf(Boolean(process.env.NW_BASELINE_ROOT))('preserves all regional overlap decisions on real and adversarial rows',async()=>{
 const root=process.env.NW_BASELINE_ROOT;
 const policy=await import(/* @vite-ignore */ path.resolve(root,'src/services/regionalSectionPolicy.js'));
 const identity=await import(/* @vite-ignore */ path.resolve(root,'src/services/newsStoryIdentity.js'));
 const snapshot=JSON.parse(await readFile(path.resolve(root,'public/newsdata/sections_latest.json'),'utf8'));
 const india=snapshot.sections.india,tn=snapshot.sections.tn;
 expect(india.length).toBeGreaterThan(0);expect(tn.length).toBeGreaterThan(0);
 const timings=[];
 for(const [section,rows,other] of [['india',india,tn],['tn',tn,india],['chennai',tn,india],['india',[...india,...india],[...tn,...tn]]]){
  const run=engine=>{const start=performance.now(),result=engine(rows,section,other);return {result,ms:performance.now()-start};};
  const a=run(policy.removeRegionalSectionOverlap),b=run(removeRegionalSectionOverlap);
  expect(b.result).toEqual(a.result);
  timings.push({section,input:rows.length,other:other.length,retained:b.result.length,baselineMs:a.ms,candidateMs:b.ms});
 }
 const extra=[{id:'same',title:'Chennai residents see heavy rainfall today',url:'https://example.org/News?id=1',publishedAt:1},{id:'same',title:'Chennai residents see heavy rainfall today',url:'https://example.org/News?id=2',publishedAt:1},{id:'same',title:'Chennai residents see heavy rainfall today',url:'https://example.org/news?id=1',publishedAt:1},{id:'same',title:'Chennai residents see heavy rainfall today',publishedAt:1},{title:'Chennai residents see heavy rainfall today',publishedAt:129600001},{title:'Chennai residents see heavy rainfall today',publishedAt:129600002},{title:'Chennai collision shuts road for hours',city:'chennai'},{title:'Chennai collision shuts road for hours',city:'trichy'}];
 const rows=[...india,...tn,...extra],prepared=rows.map(prepareRegionalNewsIdentity);
 for(let i=0;i<rows.length;i++)for(let j=0;j<rows.length;j++)expect(samePreparedRegionalNewsStory(prepared[i],prepared[j])).toBe(identity.sameRegionalNewsStory(rows[i],rows[j]));
 console.log('REAL_REGIONAL_OVERLAP_PARITY '+JSON.stringify({pairs:rows.length**2,timings}));
},120000);
