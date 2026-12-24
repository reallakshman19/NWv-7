import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useNews } from '../../context/NewsContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import {useMarket} from '../../context/MarketContext.jsx';
import {useHomeTravel} from './useHomeTravel.js';
import { useWeather } from '../../context/WeatherContext.jsx';
import { useDailyDigestSectionViewModel } from '../../viewModels/useDailyDigestSectionViewModel.js';
import { mergeBreakingNews,nextBreakingExpiry } from '../../services/breakingNewsService.js';
import { createBreakingRowProjection } from '../../services/breakingNewsIntelligence.js';
import { expandNewsEvidenceRows } from '../../services/newsClusterEvidence.js';

// Weak ownership follows the immutable mode row array, not reading page mounts.
const breakingProjections=new WeakMap();
function readingBreakingProjection(rows){
  let projection=breakingProjections.get(rows);
  if(!projection){projection=createBreakingRowProjection(expandNewsEvidenceRows(rows.filter(row=>!row?.sectionsReadingOnly)));breakingProjections.set(rows,projection);}
  return projection;
}
// Widget services are independent of the three home article engines.
export function useHomeWidgets(rows, refreshArticles) {
  const {snapshotBreaking,breakingObservedAt}=useNews();
  const {settings,updateSettings}=useSettings();
  const {activeCity,refreshWeather}=useWeather();
  const {refreshMarket}=useMarket();
  const travel=useHomeTravel(settings,activeCity,rows);
  const digest=useDailyDigestSectionViewModel();
  const refreshDigest=digest.refresh;
  const [clock,setClock]=useState(Date.now);
  const breakingRows=useDeferredValue(rows);
  const client=useMemo(()=>readingBreakingProjection(breakingRows)(Math.max(clock,breakingObservedAt||0)).items,[breakingRows,clock,breakingObservedAt]);
  const breaking=useMemo(()=>mergeBreakingNews(client,snapshotBreaking||[],8,Math.max(clock,breakingObservedAt||0)),[client,snapshotBreaking,clock,breakingObservedAt]);
  useEffect(()=>{
    const expiry=nextBreakingExpiry(breaking);
    const timer=setTimeout(()=>setClock(Date.now()),expiry==null?60000:Math.max(1,Math.min(60000,expiry-Date.now())));
    const resume=()=>{if(document.visibilityState==='visible')setClock(Date.now());};
    document.addEventListener('visibilitychange',resume);
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',resume);};
  },[breaking]);
  const themeToggleProps={theme:settings?.theme||'dark',onToggleTheme:theme=>updateSettings({...settings,theme}),language:settings?.language||'en',onLanguageChange:language=>updateSettings({...settings,language})};
  const refresh=useCallback(async()=>{
    // Digest may derive from the current provider publication; refresh independently.
    const invoke=fn=>Promise.resolve().then(fn);
    const settled=await Promise.allSettled([invoke(()=>refreshArticles(true)),invoke(()=>refreshWeather?.(true)),invoke(()=>refreshMarket?.())]);
    await Promise.allSettled([invoke(()=>refreshDigest())]);
    return {ok:settled[0].status==='fulfilled'&&settled[0].value?.ok!==false};
  },[refreshArticles,refreshWeather,refreshMarket,refreshDigest]);
  return {breaking,digest,themeToggleProps,refresh,activeCity,travel};
}
