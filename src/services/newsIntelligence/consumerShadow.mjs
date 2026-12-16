import {projectNewsModule} from './consumerProjection.mjs';
import {resolveFollowedEpisodes} from './episodeAliases.mjs';
// Pure projection of actual consumer inputs. Does not acquire data, rank rows,
// infer additional associations or publish to any live module.
export function buildConsumerShadow({registry,mainRows,insightRows,buzzRows,followedIds,storyLimit,canonicalUrl}){
 if(!Number.isInteger(storyLimit)||storyLimit<1||typeof canonicalUrl!=='function')throw Error('Explicit shadow projection context required');
 const normalize=rows=>rows.map(r=>({...r,anchorUrl:canonicalUrl(r.anchorUrl||r.url||r.link)||null}));
 const mainInput=normalize(mainRows),insightInput=normalize(insightRows),buzzInput=normalize(buzzRows);
 const annotate=rows=>projectNewsModule({registry,rankedRows:rows,mode:'annotate',limit:rows.length});
 const main=annotate(mainInput),insightCandidates=annotate(insightInput),buzz=annotate(buzzInput);
 const insight=projectNewsModule({registry,rankedRows:insightCandidates,mode:'distinct-episodes',limit:storyLimit});
 const followInput=[...main,...insightCandidates,...buzz];
 const following=projectNewsModule({registry,rankedRows:followInput,mode:'following',limit:followedIds.length,followedIds});
 const status=resolveFollowedEpisodes(registry,followedIds);
 const counts=rows=>({total:rows.length,resolved:rows.filter(r=>r.episodeId).length,unresolved:rows.filter(r=>!r.episodeId).length});
 return {main,insight,insightCandidates,buzz,following,followingUnresolved:status.unresolved,metrics:{
  main:counts(main),insight:counts(insight),insightCandidates:counts(insightCandidates),buzz:counts(buzz),following:counts(following),
  mainOrderPreserved:main.every((r,i)=>r.url===mainInput[i].url&&r.rank===mainInput[i].rank),
  buzzOrderPreserved:buzz.every((r,i)=>r.url===buzzInput[i].url),
  distinctResolvedInsight:new Set(insight.filter(r=>r.episodeId).map(r=>r.episodeId)).size===insight.filter(r=>r.episodeId).length
 }};
}
