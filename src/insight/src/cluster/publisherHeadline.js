import policy from '../../../../config/insight_assertion_policy.json';
// Only configured, publisher-specific editorial mastheads are removable.
// No substring or fuzzy matching, no removal of words within the headline.
export function publisherHeadlineBody(row){
 const title=typeof row?.title==='string'?row.title.trim():'';
 let host;
 try{host=new URL(row.url||row.canonicalUrl).hostname.toLowerCase();}catch{return title;}
 const entry=(policy.publisherHeadlinePrefixes||[]).find(item=>item.host===host&&title.toLowerCase().startsWith(item.prefix.toLowerCase()));
 if(!entry)return title;
 return title.slice(entry.prefix.length).trim()||title;
}
