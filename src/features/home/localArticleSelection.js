import {getTravelLocationProfile} from '../../services/travelLocationProfile.js';
import {hasCityEvidence} from '../../services/storyLocationPriority.js';
const aliases={muscat:['muttrah','seeb','bawshar'],trichy:['tiruchirapalli']};
export function selectCityArticles(rows,city,limit=5){
  const key=String(city||'').toLowerCase();
  if(!key)return [];
  const original=getTravelLocationProfile({travelLocation:{city:key,enabled:true,prioritizeStories:true}},{activeWeatherCity:key});
  const profile={...original,cityKeywords:[...new Set([...(original?.cityKeywords||[]),...(aliases[key]||[]),key])]};
  return rows.filter(row=>hasCityEvidence(row,profile))
    .sort((a,b)=>(b.publishedAt||0)-(a.publishedAt||0)||a.key.localeCompare(b.key)).slice(0,limit);
}
