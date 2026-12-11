import {cleanAssertionText,assertionSentences} from '../insight/src/cluster/sourceAssertion.js';

// Reader-only sentence reconstruction. Do not change factual extraction or
// claim equality. Preserve the exact contiguous publisher passage.
const honorific=/\b(?:Mr|Mrs|Ms|Dr|Prof|St|Rev|Gen|Capt)\.$/u;
const personalInitial=/\b\p{Lu}[\p{L}'’-]+\s+\p{Lu}\.$/u;
const unfinishedQuote=text=>((text.match(/“/gu)||[]).length>(text.match(/”/gu)||[]).length)||((text.match(/"/gu)||[]).length%2===1);
const incomplete=text=>honorific.test(text)||personalInitial.test(text)||unfinishedQuote(text);
const wordKey=text=>cleanAssertionText(text).normalize('NFKC').toLowerCase().replace(/[’']s\b/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function readerSourceSentences(row){
 const full=cleanAssertionText(row?.excerpt??row?.summary);
 const segments=assertionSentences(full),out=[];
 let cursor=0;
 for(let index=0;index<segments.length;index++){
  let sentence=segments[index],start=full.indexOf(sentence,cursor);
  if(start<0)continue;
  cursor=start+sentence.length;
  while(incomplete(sentence)&&index+1<segments.length){
   const next=segments[index+1],offset=full.indexOf(next,cursor);
   if(offset<0||!/^\s*$/u.test(full.slice(cursor,offset))||(!unfinishedQuote(sentence)&&!/^\p{Lu}/u.test(next)))break;
   sentence=full.slice(start,offset+next.length);
   cursor=offset+next.length;index++;
  }
  out.push(sentence);
 }
 return out;
}
export function completeReaderPassage(row,value){
 const text=cleanAssertionText(value);
 if(!text||wordKey(text)===wordKey(row?.title))return text;
 const match=readerSourceSentences(row).find(sentence=>sentence.includes(text));
 return match||text;
}
export function incompleteReaderPassage(value){return incomplete(cleanAssertionText(value));}
// A reader presentation repeat is not claim equality or occurrence identity.
// Suppress an already visible full phrase or relocation of the same explicit temporal
// adjunct in an otherwise identical question. No broad fuzzy score, no loss of added quantities or
// qualifications, no changes to the Sources or occurrence store.
export function repeatsReaderPassage(candidate,prior){
 const a=wordKey(candidate),b=wordKey(prior);
 if(!a||!b)return false;
 if(a===b)return true;
 const words=a.split(' ');
 if(words.length>=6&&(' '+b+' ').includes(' '+a+' '))return true;
 if(!/\?/u.test(candidate)||!/\?/u.test(prior))return false;
 // Only relocate the same explicit temporal adjunct, never reorder actors
 // or predicates (e.g. a question reversing who did what).
 const adjunct=/\b(?:one|two|three|four|five|\d+)\s+years?\s+on\b/u;
 const left=adjunct.exec(a),right=adjunct.exec(b);
 return Boolean(left&&right&&left[0]===right[0]&&a.replace(adjunct,'').replace(/\s+/g,' ').trim()===b.replace(adjunct,'').replace(/\s+/g,' ').trim());
}
