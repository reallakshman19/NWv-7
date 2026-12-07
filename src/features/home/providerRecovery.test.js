import {expect,it} from 'vitest';
import {isRetainedHomePublication} from './bundledPublication.js';
import {resolveReadingWindow,firstReadingRows} from './readingWindow.js';
import {buildTimelineEvents} from './timeline/timelineEngine.js';
import {composeNewspaper} from './newspaper/newspaperEngine.js';
import {rowsFromHomeSnapshot,publicationTime,mergeProviderRows,filterHomeSections,articleHomeSections} from './providerArticles.js';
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

it('keeps older report dates and derives separate initial reading surfaces without changing saved preferences',()=>{
 const rows=rowsFromHomeSnapshot(snapshot,{sections:['chennai','local']});
 const selected={hours:24};
 const reading=resolveReadingWindow(rows,selected,now);
 expect(selected.hours).toBe(24);
 expect(reading.olderSince).toBe(row.publishedAt);
 const first=firstReadingRows(rows,reading.preferences,now);
 expect(buildTimelineEvents(first,reading.preferences,now).length).toBeGreaterThan(0);
 expect(composeNewspaper(first,reading.preferences,now).headlines.length).toBeGreaterThan(0);
 const fresh={...rows[0],publishedAt:now-1000};
 expect(resolveReadingWindow([fresh,...rows],selected,now)).toEqual({preferences:selected,olderSince:null});
 expect(resolveReadingWindow([],selected,now).olderSince).toBeNull();
});

it('retains newer report identity while recovering optional media from an older observation of the same report',()=>{
 const current={key:'same',title:'Corrected headline',publishedAt:now,summary:'',imageUrl:null};
 const earlier={key:'same',title:'Earlier headline',publishedAt:now-1000,summary:'Publisher excerpt',imageUrl:'https://example.com/photo.jpg',imageSource:'publisher_feed'};
 const [merged]=mergeProviderRows([current],[earlier]);
 expect(merged.title).toBe(current.title);expect(merged.publishedAt).toBe(now);expect(merged.imageUrl).toBe(earlier.imageUrl);expect(merged.summary).toBe(earlier.summary);
});

it('uses source observation time instead of arrival order or excerpt length',()=>{
 const current={key:'same',title:'Corrected headline',publishedAt:now-5000,observedAt:now-4000,contentObservedAt:now,summary:'Corrected excerpt',description:'Corrected excerpt'};
 const stale={...current,title:'Old headline',contentObservedAt:now-2000,summary:'Longer stale publisher excerpt that must not be restored',description:'Longer stale publisher excerpt that must not be restored'};
 for(const rows of [[current,stale],[stale,current]]){
  const [merged]=mergeProviderRows([rows[0]],[rows[1]]);
  expect(merged.title).toBe(current.title);expect(merged.summary).toBe(current.summary);expect(merged.description).toBe(current.description);expect(merged.contentObservedAt).toBe(now);expect(merged.observedAt).toBe(current.observedAt);
 }
});

it('preserves actual report membership in multiple acquisition lanes without duplicating identity',()=>{
 const shared={title:'One report in World and Business',url:'https://www.bbc.com/news/a',publishedAt:now-1000,source:'BBC',sourceGroup:'bbc'};
 const publication={fetchedAt:now,sections:{world:[shared],business:[shared]}};
 const rows=rowsFromHomeSnapshot(publication,{sections:['world','business']});
 expect(rows).toHaveLength(1);
 expect(articleHomeSections(rows[0])).toEqual(['business','world']);
 for(const section of ['world','business']){
  const visible=filterHomeSections(rows,[section]);
  expect(visible).toHaveLength(1);expect(visible[0].section).toBe(section);
  expect(articleHomeSections(visible[0])).toEqual([section]);
 }
 expect(articleHomeSections(rows[0])).toEqual(['business','world']);
 expect(filterHomeSections(rows,['world','business'],['bbc'])).toEqual([]);
});
