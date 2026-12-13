// Independent recovery is a lane projection, never a newly ranked Git edition.
import {isAuthorityStoryUsable,sectionPublicationTime,AUTHORITY_FUTURE_SKEW_MS} from '../adapters/sectionsSnapshotAuthority.js';
import {mergePublisherCoverage} from './livePublisherCoverage.js';
import {isPublicationArticleWithdrawn} from '../adapters/sectionsReadingFallback.js';
const epochOf=(snapshot,lane)=>snapshot.sectionOrigins?.[lane]||{
  effective:snapshot.runtimeDataSource?.effective||'github_static',
  fetchedAt:Number(snapshot.fetchedAt),contentHash:snapshot.contentHash||'',
  epochId:snapshot.preview?.epochId||null,deliveryEvidence:snapshot.deliveryEvidence||null
};
function validLane(snapshot,lane,now){
 const at=sectionPublicationTime(snapshot,lane);
 return at>0&&at<=now+AUTHORITY_FUTURE_SKEW_MS&&snapshot.sectionPublication?.[lane]?.status==='fresh'&&
 Array.isArray(snapshot.sections?.[lane])&&snapshot.sections[lane].some(row=>!isPublicationArticleWithdrawn(row,at)&&isAuthorityStoryUsable(row,lane,now));
}
export function recoverSectionEdition(primary,live,now=Date.now()){
 if(!live)return primary;
 if(!primary)return live;
 const sections={...primary.sections},metadata={...primary.sectionPublication},quality={...primary.sectionQuality};
 const origins=Object.fromEntries(Object.keys(sections).map(lane=>[lane,epochOf(primary,lane)]));
 const recovered=[];
 for(const lane of Object.keys(live.sections||{})){
  // An unsuccessful publisher lane, including backfilled rows, never refreshes its clock.
  if(!validLane(live,lane,now)||sectionPublicationTime(live,lane)<=sectionPublicationTime(primary,lane))continue;
  const at=sectionPublicationTime(live,lane);
  const items=live.sections[lane].filter(row=>!isPublicationArticleWithdrawn(row,at)&&isAuthorityStoryUsable(row,lane,now));
  if(!items.length)continue;
  sections[lane]=items;metadata[lane]={...live.sectionPublication[lane]};origins[lane]=epochOf(live,lane);
  if(live.sectionQuality?.[lane])quality[lane]=live.sectionQuality[lane];else delete quality[lane];
  recovered.push(lane);
 }
 if(!recovered.length){
  // Report failed attempts without changing content identity or producer clocks.
  if(!Object.keys(live.publisherCoverage||{}).length)return primary;
  const publisherCoverage=mergePublisherCoverage(primary.publisherCoverage,live.publisherCoverage);
  return {...primary,publisherCoverage};
 }
 for(const lane of Object.keys(sections)){
  if(!metadata[lane])metadata[lane]={fetchedAt:sectionPublicationTime(primary,lane),status:'fresh'};
 }
 // Do not label a composite with the hash of either constituent. Ranking
 // consumers use the original per-lane epoch, not the composite envelope.
 return {...primary,schemaVersion:2,fetchedAt:Math.max(Number(primary.fetchedAt),Number(live.fetchedAt)),
  contentHash:'',sections,sectionPublication:metadata,sectionQuality:quality,
  sectionOrigins:origins,provisional:true,recoveredLanes:recovered,
  publisherCoverage:mergePublisherCoverage(primary.publisherCoverage,live.publisherCoverage),
  runtimeDataSource:{...live.runtimeDataSource,effective:'stateless_mixed',fallback:false,fallbackReason:null}};
}
export function sectionOrigin(snapshot,lane){return snapshot?.sectionOrigins?.[lane]||null;}
