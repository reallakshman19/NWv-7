import {expect,it} from 'vitest';
import {needsGlobalSections} from './newsDemand.js';
import {selectCityArticles} from './localArticleSelection.js';
it('does not start global Sections polling solely to display alternate home layouts',()=>{
  expect(needsGlobalSections('/',{uiMode:'timeline'})).toBe(false);
  expect(needsGlobalSections('/',{uiMode:'newspaper'})).toBe(false);
  expect(needsGlobalSections('/',{uiMode:'classic'})).toBe(true);
  expect(needsGlobalSections('/tech-social',{uiMode:'timeline'})).toBe(true);
  expect(needsGlobalSections('/',{uiMode:'newspaper',followedTopics:[{id:'topic'}]})).toBe(true);
});
it('does not substitute Muscat or regional stories for selected Chennai city',()=>{
 const rows=[{key:'a',title:'Muscat road closure',section:'local'},{key:'b',title:'Chennai rain warning',section:'tn'},{key:'c',title:'State budget',section:'tn'}];
 expect(selectCityArticles(rows,'chennai').map(x=>x.key)).toEqual(['b']);
 expect(selectCityArticles(rows,'muscat').map(x=>x.key)).toEqual(['a']);
});
