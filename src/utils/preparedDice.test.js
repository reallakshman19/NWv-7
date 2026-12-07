import {it,expect} from 'vitest';
import stringSimilarity from 'string-similarity';
import {prepareDiceBigrams,compareDiceBigrams} from './preparedDice.js';

it('preserves exact library scores including repeated bigrams, whitespace and UTF-16',()=>{
 const cases=['','a','b','aa','aaa','aaaa','abababa','a b a','ab\tba','\u00a0ab\n','A B','Tamil தமிழ்','عمان','😀😀','😀a😀','\ud800','a\ud800b'];
 let seed=137;
 const alphabet=['a','b','c',' ','\t','😀','é','ம'];
 for(let i=0;i<80;i++){
   let word='';for(let j=0;j<i%17;j++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;word+=alphabet[seed%alphabet.length];}cases.push(word);
 }
 const prepared=cases.map(prepareDiceBigrams);
 for(let i=0;i<cases.length;i++)for(let j=0;j<cases.length;j++){
   expect(compareDiceBigrams(prepared[i],prepared[j])).toBe(stringSimilarity.compareTwoStrings(cases[i],cases[j]));
 }
 // A repeated comparison must not consume the prepared frequency counts.
 expect(compareDiceBigrams(prepared[4],prepared[5])).toBe(compareDiceBigrams(prepared[4],prepared[5]));
});
