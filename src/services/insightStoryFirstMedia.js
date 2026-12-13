import {canonicalNewsUrl} from './newsStoryIdentity.js';
import {directArticleMediaKey} from './insightPublishedMedia.js';
import {articleImageCandidates,mediaResponseRank} from '../features/home/articlePresentation.js';

// Media is a presentation-only, exact-article projection of existing Sections
// snapshots. No event or rank inference, publisher fetch, or browser archive scan.
const articleKey=value=>{const direct=directArticleMediaKey(value);return direct?canonicalNewsUrl(direct):'';};
const withdrawn=row=>/^(withdrawn|removed|expired|retracted)$/i.test(String(row?.status||''));
export function collectStoryFirstMedia(index,snapshot,referenceMs){
 const clock=snapshot?.fetchedAt;
 if(!Number.isFinite(clock)||clock>referenceMs||!snapshot?.contentHash)return;
 for(const rows of Object.values(snapshot.sections||{})){
  if(!Array.isArray(rows))continue;
  for(const root of rows)for(const row of [root,...(Array.isArray(root?.newsEvidenceRows)?root.newsEvidenceRows:[]),...(Array.isArray(root?.topFeedEvidenceRows)?root.topFeedEvidenceRows:[])]){
   const url=row?.url||row?.link||row?.canonicalUrl;
   const key=articleKey(url),source=String(row?.source||row?.publisher||'').trim();
   if(!key||!source)continue;
   const prior=index.get(key);
   if(prior&&prior.clock>clock)continue;
   if(withdrawn(row)){index.set(key,{clock,media:null});continue;}
   if(prior?.clock===clock&&!prior.media)continue;
   const images=articleImageCandidates(row,referenceMs).filter(u=>mediaResponseRank(row,u,referenceMs)!==2);
   if(!images.length)continue;
   if(prior?.clock===clock&&prior.media)continue;
   index.set(key,{clock,media:{source,link:url,imageUrl:images[0],imageAlternatives:images.slice(1),imageObservations:row.imageObservations,imageWidth:row.imageWidth,imageHeight:row.imageHeight}});
  }
 }
}
export function storyFirstArchiveMedia(index,anchorUrl){
 return index.get(articleKey(anchorUrl))?.media;
}
export function storyFirstMediaRow(story){
 if(!story)return null;
 const anchor=story.anchorUrl||story.rankAnchors?.[0]?.url;
 const key=articleKey(anchor);
 if(!key)return null;
 const media=story.imageMedia;
 if(media&&articleKey(media.link)===key&&media.source&&articleImageCandidates(media).length){
  return {...media,id:story.id,title:story.title};
 }
 // An explicitly withdrawn or mismatched media record must not fall back.
 if(media!==undefined)return null;
 // Older publications have a single image attached to their original anchor.
 if(!story.imageUrl)return null;
 const source=new URL(key).hostname;
 const row={id:story.id,title:story.title,source,link:anchor,imageUrl:story.imageUrl};
 return articleImageCandidates(row).length?row:null;
}
