import {useEffect,useState} from 'react';
import {loadSectionsSnapshot} from '../adapters/sectionsSnapshotFetcher.js';
import {indexPublishedInsightMedia} from '../services/insightPublishedMedia.js';
const EMPTY=new Map();
// Optional presentation enhancement; it cannot hold up or change the story
// acquisition, retention, ranking, or evidence. Reuse the shared in-flight load.
export function useInsightPublishedMedia(enabled,edition){
 const [index,setIndex]=useState(EMPTY);
 useEffect(()=>{
  if(!enabled)return;
  let active=true;
  const controller=new AbortController();
  loadSectionsSnapshot({signal:controller.signal}).then(snapshot=>{
   if(active)setIndex(indexPublishedInsightMedia(snapshot));
  }).catch(()=>{if(active)setIndex(EMPTY);});
  return()=>{active=false;controller.abort();};
 },[enabled,edition]);
 return enabled?index:EMPTY;
}
