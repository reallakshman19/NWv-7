// Exact string-similarity 4.x Dice coefficient: strip JS whitespace, then
// count overlapping UTF-16 bigrams with multiplicity. Inputs are immutable
// within the caller's prepared comparison pass. Never mutate a frequency map.
export function prepareDiceBigrams(value){
  const text=value.replace(/\s+/g,'');
  const counts=new Map();
  for(let i=0;i<text.length-1;i++){
    const pair=text.slice(i,i+2);
    counts.set(pair,(counts.get(pair)||0)+1);
  }
  return {text,counts};
}
export function compareDiceBigrams(a,b){
  if(a.text===b.text)return 1;
  if(a.text.length<2||b.text.length<2)return 0;
  const [small,large]=a.counts.size<=b.counts.size?[a.counts,b.counts]:[b.counts,a.counts];
  let intersection=0;
  for(const [key,count] of small)intersection+=Math.min(count,large.get(key)||0);
  return 2*intersection/(a.text.length+b.text.length-2);
}
