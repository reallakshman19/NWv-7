// Producer-only episode evidence independent of grammatical claim extraction.
 // Similarity alone is not a membership witness. Preserve verbatim source spans.
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[’']s\b/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const tokens=s=>normalize(s).split(' ').filter(Boolean);
const contains=(s,t)=>(' '+normalize(s)+' ').includes(' '+t+' ');
const unique=a=>[...new Set(a)].sort();
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('en',{granularity:'sentence'}):null;
const sentences=s=>segmenter?[...segmenter.segment(s)].map(v=>v.segment.trim()):s.split(/(?<=[.!?])\s+/u);
export function buildEpisodeIndex(prepared,policy){
 const frames=new Map(),frequency=new Map(),postings=new Map();
 const add=(map,k,id)=>{if(!map.has(k))map.set(k,new Set());map.get(k).add(id);};
 if(!policy?.identity||!policy.referenceIdentity||!policy.issueFrame)return null;
 const stop=new Set([...policy.stopWords,...policy.referenceIdentity.ignoredNames,...policy.issueFrame.ignoredContext]);
 const useful=t=>t.length>=policy.minTokenLength&&!stop.has(t)&&/\p{L}/u.test(t);
 const span=text=>({text,words:unique(tokens(text).filter(useful))});
 // A list of proper names is not enough: appositives and multiple
 // participants are normal. Require a grouped heading and an explicit
 // plurality witness in the remaining headline.
 const compoundTitle=text=>{
  const [heading,...rest]=String(text||'').split(':');
  return rest.length>0&&/\p{Lu}[\p{L}\p{M}\p{N}-]+\s*(?:,|\s+and\s+|\s+&\s+)\s*\p{Lu}[\p{L}\p{M}\p{N}-]+/u.test(heading)&&
   /\b(?:two|three|four|twin|multiple|several|pair of|both)\b/iu.test(rest.join(':'));
 };
 const phrases=text=>{const ts=tokens(text),out=[];for(let i=0;i+1<ts.length;i++)if(useful(ts[i])&&useful(ts[i+1])&&ts[i]!==ts[i+1])out.push(ts[i]+' '+ts[i+1]);return unique(out);};
 for(const [id,v] of prepared){
  const title=span(v.row.title),lead=String(v.row.summary||v.row.excerpt||'').slice(0,policy.referenceIdentity.maxLeadCharacters);
  const spans=[title,...sentences(lead).slice(0,policy.referenceIdentity.maxLeadSentences).filter(Boolean).map(span)];
  const words=unique(spans.flatMap(s=>s.words));
  const names=unique([...(v.historical.names||[]),...(v.historical.places||[])].map(normalize).filter(n=>tokens(n).some(useful)&&spans.some(s=>contains(s.text,n))));
  const titlePhrases=phrases(title.text);
  const allPhrases=unique(spans.flatMap(s=>phrases(s.text)));
  const frame={title,spans,words,names,titlePhrases,allPhrases,compound:compoundTitle(title.text)};
  frames.set(v,frame);
  for(const t of words)add(frequency,t,id);
  for(const phrase of allPhrases)add(postings,'phrase:'+phrase,id);
  for(const phrase of titlePhrases)add(postings,'title:'+phrase,id);
 }
 const index={frames,frequency,postings,size:prepared.size,policy};
 for(const f of frames.values()){f.rareWords=new Set(f.words.filter(t=>rare(t,index)));f.rarePhrases=new Set(f.allPhrases.filter(p=>rarePhrase(p,index)));f.titlePhraseSet=new Set(f.titlePhrases);}
 return index;
}
function rare(t,index){return index.size>0&&(index.frequency.get(t)?.size||0)/index.size<=index.policy.identity.maxObjectDocumentFraction;}
function rarePhrase(p,index){return tokens(p).every(t=>rare(t,index));}
export function episodeDependencies(v,index){
 const f=index?.frames.get(v);if(!f)return [];
 return [[...f.rareWords],[...f.rarePhrases],f.compound];
}
export function episodeCandidates(v,index){
 const f=index?.frames.get(v),ids=new Set();if(!f)return ids;
 for(const p of f.titlePhrases)if(f.rarePhrases.has(p))for(const id of index.postings.get('phrase:'+p)||[])ids.add(id);
 for(const p of f.rarePhrases)if(!f.titlePhraseSet.has(p))for(const id of index.postings.get('title:'+p)||[])ids.add(id);
 return ids;
}
export function compareEpisodeNucleus(left,right,index,occurrenceConflict){
 if(!index||occurrenceConflict)return null;
 const a=index.frames.get(left),b=index.frames.get(right);if(!a||!b)return null;
 const age=Math.abs(left.row.publishedAt-right.row.publishedAt);
 if(!Number.isFinite(age)||age>index.policy.historyHours*3600000)return null;
 const sharedNames=a.names.filter(n=>b.names.includes(n)&&tokens(n).some(t=>rare(t,index)));
 const phrases=[...a.rarePhrases].filter(p=>b.rarePhrases.has(p)&&(a.titlePhraseSet.has(p)||b.titlePhraseSet.has(p)));
 // Require a rare literal phrase plus an independent rare contextual term
 // in both source-local clauses. A bare name, geography or topic is insufficient.
 const matches=[];
 const nameWords=new Set(sharedNames.flatMap(tokens));
 const commonHeadline=a.title.words.filter(t=>b.title.words.includes(t)&&rare(t,index));
 for(const phrase of phrases){
  const terms=tokens(phrase);
  for(const x of a.spans.filter(s=>contains(s.text,phrase)))for(const y of b.spans.filter(s=>contains(s.text,phrase))){
   const context=x.words.filter(t=>y.words.includes(t)&&!terms.includes(t)&&rare(t,index));
   if(!context.length)continue;
   const headlineSupport=context.some(t=>a.title.words.includes(t)&&b.title.words.includes(t))||
    sharedNames.some(n=>contains(x.text,n)&&contains(y.text,n)&&tokens(n).some(t=>!terms.includes(t)));
   if(!headlineSupport)continue;
   const bothTitles=a.titlePhrases.includes(phrase)&&b.titlePhrases.includes(phrase);
   const namedOnly=sharedNames.some(n=>terms.every(t=>tokens(n).includes(t)));
   const nonNameContext=context.filter(t=>!nameWords.has(t));
   const independentHeadline=commonHeadline.filter(t=>!terms.includes(t)&&!nameWords.has(t));
   const substantive=!(a.compound!==b.compound)&&(!namedOnly||nonNameContext.length>=index.policy.identity.minDistinctiveObjectTerms)&&
    (bothTitles||independentHeadline.length>0)&&
    !/[?？]/u.test(a.title.text)&&!/[?？]/u.test(b.title.text);
   matches.push({phrase,context,sharedNames,bothTitles,substantive,leftSpan:x.text,rightSpan:y.text});
  }
 }
 if(!matches.length)return null;
 // Distinct rare tokens are cumulative evidence, not a confidence probability.
 matches.sort((x,y)=>Number(y.substantive)-Number(x.substantive)||y.context.length-x.context.length||y.phrase.length-x.phrase.length||x.phrase.localeCompare(y.phrase)||x.leftSpan.localeCompare(y.leftSpan)||x.rightSpan.localeCompare(y.rightSpan));
 const w=matches[0];
 return {type:w.substantive?'same-story':'related-context',basis:w.substantive?'distinctive episode phrase with separate source-local context':'shared source context without sufficient issue identity',storyKey:null,evidence:[{...w,limitation:'Shared reported episode context; not occurrence equivalence or independent factual confirmation.'}]};
}
