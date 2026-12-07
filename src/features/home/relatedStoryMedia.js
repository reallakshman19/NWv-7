import {articleImageCandidates,mediaResponseRank} from './articlePresentation.js';
import {canonicalNewsUrl,newsIdentityConflict} from '../../services/newsStoryIdentity.js';
import {titleText,termOverlap} from './articleCandidates.js';
// Only use members of the already composed event. A stricter identity check
// protects against loose user-configured grouping and generic related topics.
export function confidentMediaRelation(article,other){
  if(!article||!other||article.key===other.key||!article.publishedAt||!other.publishedAt||Math.abs(article.publishedAt-other.publishedAt)>24*3600000||newsIdentityConflict(article,other))return false;
  const a=article.eventId||article.event_id,b=other.eventId||other.event_id;
  if(a&&b)return String(a)===String(b);
  const left=titleText(article),right=titleText(other);
  if(!left||!right||left.split(' ').length<5||right.split(' ').length<5)return false;
  const overlap=termOverlap(article,other);
  return left===right||overlap.shared>=5&&overlap.ratio>=.94;
}
export function storyPhotoCandidates(article,related=[]){
  const candidates=[],seen=new Set(),now=Date.now();
  const add=(row,isRelated,max)=>{
    const source=String(row.source||'').trim(),link=canonicalNewsUrl(row.link||row.url);
    if(isRelated&&(!source||!link))return;
    for(const url of articleImageCandidates(row).slice(0,max)){
      if(seen.has(url))continue;
      seen.add(url);candidates.push({url,source,link,related:isRelated,rank:mediaResponseRank(row,url,now)});
    }
  };
  add(article,false,3);
  for(const row of related){
    if(confidentMediaRelation(article,row))add(row,true,1);
    if(candidates.length>=5)break;
  }
  // Never try a recently rejected original before a usable related photo.
  // Still retain rejected originals as last-resort URLs, since collector and
  // browser HTTP outcomes can differ. No extra network request is introduced.
  return candidates.sort((a,b)=>(a.rank===2)-(b.rank===2)).slice(0,5).map(({rank:_,...candidate})=>candidate);
}
