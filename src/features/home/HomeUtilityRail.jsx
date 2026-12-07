import React from 'react';
import {useMediaQuery} from '../../hooks/useMediaQuery.js';
import QuickWeather from '../../components/QuickWeather.jsx';
import TravelLocationBanner from '../../components/travel/TravelLocationBanner.jsx';
import DailyDigestSection from '../../components/DailyDigestSection.jsx';
import HomeCityNews from './HomeCityNews.jsx';
import './homeReadingLayout.css';
export default function HomeUtilityRail({widgets}){
  const {isDesktop}=useMediaQuery();
  const {travel,activeCity,digest}=widgets;
  const showDigest=digest.hasCards||digest.loading||digest.availability!=='UNKNOWN'||Boolean(digest.error);
  return <aside id="home-utilities" className="home-utility-rail" aria-label="Weather, local news and digest">
    <details className="home-utility-panel" open={isDesktop}>
      <summary>Weather &amp; local news</summary>
      <QuickWeather/>
      <TravelLocationBanner profile={travel.profile}/>
      <HomeCityNews rows={travel.localRows} city={activeCity}/>
      {travel.profile?.prioritizeStories&&travel.profile.key!==String(activeCity||'').toLowerCase()&&<HomeCityNews rows={travel.localRows} city={travel.profile.key}/>}
    </details>
    {showDigest&&<details className="home-utility-panel" open={isDesktop}><summary>Daily Digest</summary><DailyDigestSection {...digest} onRefresh={digest.refresh}/></details>}
  </aside>;
}
