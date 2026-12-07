import {expect,it} from 'vitest';
import {reconcileArticleStates} from './homeArticleStore.js';
import {mergeEditionEntries} from './newspaper/mergeEditionEntries.js';
import {saveEdition,editionSlot} from './newspaper/editionArchive.js';
import {writeHomeState,readHomeState,reconcileHomeCopies} from './homeStorage.js';
const now=Date.now();
const a={title:'Report A',link:'https://example.com/a',publishedAt:now-1000,section:'world'};
const b={title:'Report B',link:'https://example.com/b',publishedAt:now-1000,section:'world'};
it('preserves distinct reports from both tabs and the later revision of matching reports',()=>{
 const value=reconcileArticleStates({rows:[a,b],at:now},{rows:[{...a,title:'older revision'}],at:now-100},now);
 expect(value.rows.map(x=>x.title).sort()).toEqual(['Report A','Report B']);
 expect(value.at).toBe(now);
});
it('merges saved edition slots without replacing a newer edition with an older save',()=>{
 const first={day:'a',savedAt:now,edition:{headlines:[]}},second={day:'b',savedAt:now-1,edition:{headlines:[]}};
 const value=mergeEditionEntries([first],[{...first,savedAt:now-100},second],7,now);
 expect(value).toEqual([first,second]);
});
it('serializes competing writes and retains reconciled data even in memory-only environments',async()=>{
 const key='test-reconciled-home';
 const merge=(old,next)=>[...new Set([...old,...next])];
 await Promise.all([writeHomeState(key,['a'],{merge}),writeHomeState(key,['b'],{merge})]);
 expect(await readHomeState(key)).toEqual(['a','b']);
});

it('retains fallback records when IndexedDB becomes available again',()=>{
 const merge=(a,b)=>[...new Set([...a,...b])];
 expect(reconcileHomeCopies(['disk'],['fallback'],merge)).toEqual(['disk','fallback']);
 expect(reconcileHomeCopies(null,['fallback'],merge)).toEqual(['fallback']);
});

it('retains the complete edition and a later partial copy; rejects stale complete replacements',()=>{
 const report={key:'a',title:'Complete',link:'https://example.com/a'};
 const complete={headlines:[report],leads:[],briefs:[],contentAt:now-1000};
 const initial=saveEdition([],complete,7,now,'daily');
 const partial={...complete,headlines:[{...report,title:'Partial'}],partial:true,contentAt:now-2000};
 const later=saveEdition(initial,partial,7,now+1,'daily');
 expect(later.find(e=>e.day===editionSlot(now,'daily')).edition.headlines[0].title).toBe('Complete');
 expect(later.find(e=>e.day.endsWith(' · Partial')).edition.headlines[0].title).toBe('Partial');
 expect(mergeEditionEntries(later,initial,7,now+1)).toEqual(mergeEditionEntries(initial,later,7,now+1));
 const oldComplete=saveEdition([], {...complete,headlines:[{...report,title:'Stale complete'}],contentAt:now-3000},7,now+2,'daily');
 expect(mergeEditionEntries(later,oldComplete,7,now+2).find(e=>e.day===editionSlot(now,'daily')).edition.headlines[0].title).toBe('Complete');
});

import {mergeArticleState,normalizeArticleState,emptyArticleState} from './homeArticleStore.js';
it('keeps normalized row and array identity across no-op merges and prunes expired rows',()=>{
 const row={...a,key:'a',observedAt:now,contentObservedAt:now};
 const state=mergeArticleState(emptyArticleState(),[row],now,now);
 expect(normalizeArticleState(state,now)).toBe(state);
 expect(mergeArticleState(state,[state.rows[0]],now,now)).toBe(state);
 const advanced=mergeArticleState(state,[],now+1,now+1);
 expect(advanced.rows).toBe(state.rows);
 expect(mergeArticleState(state,[],now,now+169*3600000).rows).toEqual([]);
});


import {rowsFromHomeSnapshot} from './providerArticles.js';
import {titleTerms,termOverlap} from './articleCandidates.js';
it('shares identical publication projections without sharing layout policy or membership filters',()=>{
 const snapshot={fetchedAt:now,sections:{world:[a],business:[{...b,section:'business'}]}};
 const first=rowsFromHomeSnapshot(snapshot,{sections:['world'],providerMode:'auto'});
 const second=rowsFromHomeSnapshot(snapshot,{sections:['world'],providerMode:'published',refreshMinutes:60});
 expect(first).not.toBe(second);expect(first[0]).toBe(second[0]);
 first.pop();expect(rowsFromHomeSnapshot(snapshot,{sections:['world']})).toHaveLength(1);
 const other=rowsFromHomeSnapshot(snapshot,{sections:['business']});expect(other.map(r=>r.title)).toEqual(['Report B']);
 const revision={...snapshot,sections:{world:[{...a,title:'Updated A'}]}};
 expect(rowsFromHomeSnapshot(revision,{sections:['world']})[0].title).toBe('Updated A');
});
it('shares pure title features without returning mutable cached arrays or stale revisions',()=>{
 const row={title:'Airport runway reopens after heavy rain'};
 const terms=titleTerms(row);terms.push('invented');expect(titleTerms(row)).not.toContain('invented');
 expect(termOverlap(row,{...row})).toMatchObject({ratio:1});
 row.title='Different event';expect(titleTerms(row)).toEqual(['different','event']);
});
