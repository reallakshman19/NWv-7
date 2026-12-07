import {expect,it} from 'vitest';
import {isRetainedHomePublication} from './bundledPublication.js';
import {rowsFromHomeSnapshot,publicationTime} from './providerArticles.js';
const now=Date.now();
const row={title:'Actual report',url:'https://example.com/a',publishedAt:now-48*3600000};
const snapshot={schemaVersion:2,fetchedAt:now-48*3600000,sections:{tn:[row],muscat:[{...row,url:'https://example.com/b'}],topStories:[{...row,url:'https://example.com/c'}]}};
it('admits a structurally valid retained publication without claiming fresh authority',()=>{
 expect(isRetainedHomePublication(snapshot,now)).toBe(true);
 expect(isRetainedHomePublication({...snapshot,fetchedAt:now-169*3600000},now)).toBe(false);
 expect(isRetainedHomePublication({...snapshot,fetchedAt:now+600000},now)).toBe(false);
});
it('reads actual publication lanes independently of the Classic front page and preserves dates',()=>{
 const rows=rowsFromHomeSnapshot(snapshot,{sections:['chennai','local']});
 expect(rows.map(x=>x.section)).toEqual(['chennai','local']);
 expect(rows.every(x=>x.publishedAt===row.publishedAt&&x.observedAt===snapshot.fetchedAt)).toBe(true);
 expect(rowsFromHomeSnapshot(snapshot,{sections:[]})).toEqual([]);
 expect(publicationTime({...row,timestampConfidence:'low'})).toBe(null);
});
