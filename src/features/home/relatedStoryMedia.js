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
export function storyPhotoCandidates(article,related=[],now=Date.now()){
  if(!article)return [];
  const candidates=[],seen=new Set();
  const add=(row,isRelated,max)=>{
    const source=String(row.source||'').trim(),link=canonicalNewsUrl(row.link||row.url);
    if(isRelated&&(!source||!link))return;
    let added=0;
    for(const url of articleImageCandidates(row,now)){
      if(seen.has(url)||mediaResponseRank(row,url,now)===2)continue;
      seen.add(url);candidates.push({url,source,link,related:isRelated});
      if(++added>=max)break;
    }
  };
  add(article,false,3);
  for(const row of Array.isArray(related)?related:[]){
    if(confidentMediaRelation(article,row))add(row,true,1);
    if(candidates.length>=5)break;
  }
  // Negative observations are temporary delivery hints, not article rejection.
  // All original URLs remain on the report and become eligible after expiry.
  return candidates.slice(0,5);
}

// Collector restrictions are advisory observations with expiration. Return
// only expiry times for URLs that could genuinely be used by this article.
export function nextPhotoObservationRetry(article,related=[],now=Date.now()){
  const rows=[article,...(Array.isArray(related)?related:[]).filter(row=>confidentMediaRelation(article,row)&&String(row.source||'').trim()&&canonicalNewsUrl(row.link||row.url))];
  let due=Infinity;
  for(const row of rows)for(const url of articleImageCandidates(row,now)){
    if(mediaResponseRank(row,url,now)!==2)continue;
    const observed=(Array.isArray(row?.imageObservations)?row.imageObservations:[]).filter(x=>x?.url===url).sort((a,b)=>(b.checkedAt||0)-(a.checkedAt||0))[0];
    const end=Number(observed?.checkedAt)+1800000;
    if(end>now)due=Math.min(due,end);
  }
  return Number.isFinite(due)?due:null;
}
