import {publicationUrls} from '../utils/publicationUrls.js';
import {newestPublication} from '../utils/sharedPublication.js';
import {publicationFingerprint} from '../utils/publicationEdition.js';
import {markPublicationValueApplied} from '../utils/publicationClocks.js';
import {fetchWithTimeout} from '../utils/withTimeout.js';

const PATH='data/weather_snapshot.json';
export const weatherPublicationVersion=()=>publicationFingerprint([PATH]);
const receipts=new WeakMap();
export async function loadWeatherPublication(signal){
 const result=await newestPublication(publicationUrls(PATH),async url=>{
  const response=await fetchWithTimeout(url,{cache:'no-store',credentials:'omit',signal});
  if(!response.ok)return null;
  const value=await response.json();
  return value&&typeof value==='object'&&!Array.isArray(value)&&Number.isFinite(Number(value.fetchedAt))?value:null;
 },value=>Number(value.fetchedAt),{signal});
 return result?.value||null;
}
// City clocks, not envelope arrival time, determine whether a forecast advances.
export function selectPublishedWeather(publication,city,existing,isUsable){
 const row=publication?.[String(city).toLowerCase()];
 if(!isUsable(row))return null;
 if(isUsable(existing)&&Number(existing.fetchedAt)>=Number(row.fetchedAt))return existing;
 const selected={...row,sourceMode:'snapshot'};
 receipts.set(selected,publication);
 return selected;
}
export function markWeatherPublicationApplied(cityData){
 const publication=cityData&&receipts.get(cityData);
 return publication?markPublicationValueApplied(publication):false;
}
