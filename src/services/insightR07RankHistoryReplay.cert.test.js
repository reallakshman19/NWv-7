import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import manifest from '../../benchmarks/insight/r25-pinned-editions.json';
import {getDefaultSettings} from '../utils/storage.js';
import {buildPublishedRankObservation} from './insightPublishedRankHistory.js';
import {storyRankHistory,mergePublishedRankHistory} from './insightRankHistory.js';
const root=process.env.INSIGHT_FIVE_DAY_INPUT_ROOT;
describe.skipIf(!root)('R07 immutable intraday rank references',()=>{
 it('checks original source rank positions across the expanded dated publication set',()=>{
  const settings=getDefaultSettings(),fingerprint='benchmark-default-profile';
  const input=[...manifest.editions,...manifest.rankOnlyEditions].map(e=>({id:e.id,snapshot:JSON.parse(fs.readFileSync(root+'/'+e.id+'/public/newsdata/sections_latest.json','utf8'))})).sort((a,b)=>a.snapshot.fetchedAt-b.snapshot.fetchedAt);
  let archive=[];const rows=[],positive=[];
  for(const {id,snapshot} of input){
   const current=buildPublishedRankObservation(snapshot,settings,fingerprint);
   expect(current?.provenance).toBe('snapshot-reference');expect(current.rows.length).toBeLessThanOrEqual(50);
   archive=mergePublishedRankHistory(archive,current,current.rankedAt);
   const histories=current.rows.map(row=>({row,history:storyRankHistory(current,archive,[row.url],120,{anchor:row.source})}));
   for(const {row,history} of histories)for(const day of history.days.filter(d=>d.dayOffset>0&&d.state==='ranked')){
    const edition=archive.find(e=>e.rankedAt===day.rankedAt&&e.provenance===day.provenance);
    expect(edition.rows.some(r=>r.rank===day.rank&&day.matchedUrls.includes(r.url))).toBe(true);
    positive.push({id,rank:row.rank,url:row.url,title:row.source?.title,day});
   }
   rows.push({id,clock:current.rankedAt,ranked:current.rows.length,sourceRows:current.rows.filter(r=>r.source).length,availableDays:histories[0]?.history.availableDays||0,priorRankMatches:histories.filter(x=>x.history.daysRanked>1).length});
  }
  const positions=rows.reduce((n,r)=>n+r.ranked,0);
  const out=process.env.INSIGHT_BENCHMARK_OUTPUT_DIR||'artifacts/insight-ranked-browser';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/r07-expanded-rank-history.json',JSON.stringify({positions,editions:rows,positive},null,2));
  console.info('[Insight expanded rank history]',JSON.stringify({positions,editions:rows,positive:positive.length}));
  expect(input.length).toBe(15);expect(positions).toBeGreaterThan(88);
 },120000);
});
