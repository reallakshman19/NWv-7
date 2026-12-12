// Source-local ongoing episode witnesses. Named site AND animal/action,
// or two named hazards AND explicit proximity, not generic topic overlap.
const norm=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[’']s\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const site=String.raw`([\p{Lu}][\p{L}-]{3,39})`;
const animal='([Tt]iger|[Ll]eopard|[Ll]ion|[Ee]lephant)';
const siteAnimal=new RegExp('(?:^|\\b(?:Escaped|Missing|Elusive)\\s+)'+site+'\\s+'+animal+'\\b','u');
const support=new RegExp('\\b(?:in|at|near)\\s+'+site+'\\s+to\\s+aid\\s+search\\s+for\\s+(?:the\\s+)?(?:elusive|missing|escaped)\\s+'+animal+'\\b','u');
const excluded=/^(?:escaped|missing|elusive|trained|wild|forest|another|rescue|animal|search|the|near|after|man)$/i;
const search=/\b(?:search|capture|escaped|escape|elusive|spotted|camera trap|still on forest premises)\b/i;
const species=/\b(?:tiger|leopard|lion|elephant)\b/i;
const hazard=/\b(?:Cyclones|Hurricanes|Typhoons|Storms)\s+([A-Z][a-z-]{2,})\s*(?:,|and|&)\s*([A-Z][a-z-]{2,})\b/u;
export function explicitSearchDay(row){
 const title=String(row?.title||'');
 const day=/\b(?:day\s+(\d{1,2})|(?:enters|on)\s+(?:the\s+)?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+day)\b/i.exec(title);
 const ord=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'];
 return day?(Number(day[1])||ord.indexOf(day[2]?.toLowerCase())+1):0;
}
export function readOngoingEpisodeScope(row){
 const title=String(row?.title||''),summary=String(row?.summary||row?.excerpt||'');
 const out={direct:[],thread:[]};
 const m=siteAnimal.exec(title)||support.exec(title);
 if(m&&!excluded.test(m[1])&&search.test(title+' '+summary)&&species.test(title)){
  out.thread.push('wildlife-search-site-species:'+norm(m[1])+'|'+norm(m[2]));
  // Only same explicit search day and same reported presence are direct
  // occurrence evidence. Search support remains a distinct stage.
  const n=explicitSearchDay(row);
  if(n&&/\b(?:spotted inside forest|still on forest premises|within forest premises)\b/i.test(title))out.direct.push(out.thread[0]+'|day:'+n+'|forest-presence');
 }
 const h=hazard.exec(title);
 if(h&&norm(h[1])!==norm(h[2])&&/\b(?:spin(?:ning)?|form(?:ed)?|storms?)\b/i.test(title)&&/\b(?:unusually close|close to (?:the )?equator|straddle(?:s|d)? (?:the )?equator|twin)\b/i.test(title)){
  out.thread.push('named-twin-hazard:'+ [norm(h[1]),norm(h[2])].sort().join('|'));
  if(/\b(?:unusually close|spin(?:ning)? close)\b/i.test(title))out.direct.push(out.thread[0]+'|proximity');
 }
 return out;
}
