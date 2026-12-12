// A succession is a continuing story, not proof that its distinct stages
// are the same occurrence. Both actors, jurisdiction and office must occur
// in one original headline. No generic topic or single-name co-mention.
const name=String.raw`([\p{L}][\p{L}'’-]*(?:\s+[\p{L}][\p{L}'’-]*){0,2}?)`;
const place=String.raw`([\p{L}][\p{L}-]*(?:\s+[\p{L}][\p{L}-]*){0,2}?)`;
const office=String.raw`(prime minister|PM|president)`;
const rules=[
 {pattern:'^'+name+'\\s+ousted as '+place+"(?:['’]s)\\s+"+office+'\\s+after '+name+'\\s+wins?\\s+(?:a\\s+)?(?:confidence\\s+)?vote\\b',order:[2,3,4,1],stage:'reported-vote'},
 {pattern:'^'+place+'\\s+parliament\\s+approves?\\s+'+name+'\\s+as\\s+'+office+',?\\s+ousting\\s+'+name+'(?=\\s*(?:[,.!;—–]|$))',order:[1,3,2,4],stage:'reported-approval'},
 {pattern:'^'+name+'\\s+becomes?\\s+'+place+"(?:['’]s)\\s+(?:new\\s+)?"+office+',?\\s+(?:replacing|ousting)\\s+'+name+'(?=\\s*(?:[,.!;—–]|$))',order:[2,3,1,4],stage:'reported-appointment'},
 {pattern:'^'+name+'\\s+on course to become\\s+'+place+'\\s+'+office+',?\\s+ousting\\s+'+name+'(?=\\s*(?:[,.!;—–]|$))',order:[2,3,1,4],stage:'prospective'}
].map(rule=>({...rule,re:new RegExp(rule.pattern,'iu')}));
const norm=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const blocked=/\b(?:not|never|denies?|rumou?rs?|could|might|would|if|whether|unconfirmed|former|acting|deputy|candidate|government|opposition|party|minister|president|parliament|leader|chief|the|new|old)\b/i;
export function readLeadershipSuccession(row){
 const title=String(row?.title||row?.headline||'').replace(/\s[-–—]\s(?:Reuters|Associated Press|AP News|AFP|PTI|ANI|BBC News)$/i,'').trim();
 if(!title||title.includes('?'))return null;
 for(const rule of rules){
  const match=rule.re.exec(title);if(!match)continue;
  const [jurisdiction,role,successor,predecessor]=rule.order.map(i=>norm(match[i]));
  if(!jurisdiction||!successor||!predecessor||blocked.test(jurisdiction)||blocked.test(successor)||blocked.test(predecessor))continue;
  const first=successor.split(' ').at(-1),second=predecessor.split(' ').at(-1);
  if(first===second||first.length<3||second.length<3)continue;
  return {key:'leadership-succession:'+jurisdiction+'|'+(role==='pm'?'prime minister':role)+'|'+first+'|'+second,successor,predecessor,stage:rule.stage,scope:match[0]};
 }
 return null;
}
export function compatibleSuccession(a,b){
 if(!a||!b||a.key!==b.key)return false;
 const compatible=(x,y)=>x===y||(!x.includes(' ')||!y.includes(' '))&&x.split(' ').at(-1)===y.split(' ').at(-1);
 return compatible(a.successor,b.successor)&&compatible(a.predecessor,b.predecessor);
}
