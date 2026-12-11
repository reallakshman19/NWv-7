import {useEffect,useState} from 'react';
import {loadSectionsSnapshot} from '../adapters/sectionsSnapshotFetcher.js';
import {indexPublishedInsightMedia} from '../services/insightPublishedMedia.js';
import {publicationUrls} from '../utils/publicationUrls.js';
import {readPublishedSnapshot} from '../utils/publishedSnapshotFetch.js';
const EMPTY=new Map();
let bundledRead=null;
function readBundledMedia(){
 // Same actual bundled publication, reading-only. No authority status changes.
 if(!bundledRead){
  const url=publicationUrls('/newsdata/sections_latest.json',{localFirst:true})[0];
  bundledRead=fetch(url,{cache:'default',credentials:'omit'}).then(response=>readPublishedSnapshot(response)).catch(()=>{bundledRead=null;return null;});
 }
 return bundledRead;
}
export function useInsightPublishedMedia(enabled,edition){
 const [index,setIndex]=useState(EMPTY);
 useEffect(()=>{
  if(!enabled)return;
  let active=true,authoritative=false;
  const controller=new AbortController();
  const apply=snapshot=>{if(active&&snapshot)setIndex(indexPublishedInsightMedia(snapshot));};
  // Do not wait for optional remote acquisition before showing known images.
  readBundledMedia().then(snapshot=>{if(!authoritative)apply(snapshot);});
  loadSectionsSnapshot({signal:controller.signal}).then(snapshot=>{
   if(snapshot){authoritative=true;apply(snapshot);}
  }).catch(()=>{});
  return()=>{active=false;controller.abort();};
 },[enabled,edition]);
 return enabled?index:EMPTY;
}
