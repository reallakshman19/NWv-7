// An explicit date inside an otherwise identical headline is a scope
// qualifier, not a publication timestamp or evidence of a verified event.
// Preserve separate editions/occurrences; a source ID can establish a revision.
const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
const monthForms=new Map(months.flatMap((m,i)=>[[m,i+1],[m.slice(0,3),i+1],...(m==='september'?[['sept',i+1]]:[])]));
const month=months.map(m=>m==='september'?'sep(?:t(?:ember)?)?':m.length===3?m:m.slice(0,3)+'(?:'+m.slice(3)+')?').join('|');
const expression=new RegExp('\\b(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+('+month+')\\.?|('+month+')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?)(?:\\s*,?\\s+(20\\d{2}))?\\b','giu');
const canonical=text=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function readDatedHeadlineScope(value){
 const title=String(value||'').normalize('NFKC');
 const matches=[...title.matchAll(expression)];
 // Multiple dates can describe a rescheduling or comparison, not a single
 // dated edition. Leave their relationship to the existing evidence engine.
 if(matches.length!==1)return null;
 const m=matches[0],day=Number(m[1]||m[4]),mon=monthForms.get((m[2]||m[3]).toLowerCase()),year=m[5]?Number(m[5]):null;
 if(!mon||day<1||day>new Date(Date.UTC(year||2000,mon,0)).getUTCDate())return null;
 const skeleton=canonical(title.slice(0,m.index)+' date scope '+title.slice(m.index+m[0].length));
 if(!skeleton||skeleton==='date scope')return null;
 return {skeleton,day,month:mon,year};
}
export function conflictingDatedHeadlineScopes(a,b){
 return Boolean(a&&b&&a.skeleton===b.skeleton&&(a.day!==b.day||a.month!==b.month||(a.year&&b.year&&a.year!==b.year)));
}
