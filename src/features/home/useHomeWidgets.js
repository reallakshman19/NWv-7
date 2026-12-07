import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNews } from '../../context/NewsContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useWeather } from '../../context/WeatherContext.jsx';
import { useDailyDigestSectionViewModel } from '../../viewModels/useDailyDigestSectionViewModel.js';
import { mergeBreakingNews,nextBreakingExpiry } from '../../services/breakingNewsService.js';
import { evaluateBreakingRows } from '../../services/breakingNewsIntelligence.js';
import { expandNewsEvidenceRows } from '../../services/newsClusterEvidence.js';

// Widget services are independent of the three home article engines.
export function useHomeWidgets(rows, refreshArticles) {
  const {snapshotBreaking,breakingObservedAt}=useNews();
  const {settings,updateSettings}=useSettings();
  const {activeCity,refreshWeather}=useWeather();
  const digest=useDailyDigestSectionViewModel();
  const refreshDigest=digest.refresh;
  const [clock,setClock]=useState(Date.now);
  const client=useMemo(()=>evaluateBreakingRows(expandNewsEvidenceRows(rows),Math.max(clock,breakingObservedAt||0)).items,[rows,clock,breakingObservedAt]);
  const breaking=useMemo(()=>mergeBreakingNews(client,snapshotBreaking||[],8,Math.max(clock,breakingObservedAt||0)),[client,snapshotBreaking,clock,breakingObservedAt]);
  useEffect(()=>{
    const expiry=nextBreakingExpiry(breaking);
    if(expiry==null)return undefined;
    const timer=setTimeout(()=>setClock(Date.now()),Math.max(1,expiry-Date.now()));
    const resume=()=>{if(document.visibilityState==='visible')setClock(Date.now());};
    document.addEventListener('visibilitychange',resume);
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',resume);};
  },[breaking]);
  const themeToggleProps={theme:settings?.theme||'dark',onToggleTheme:theme=>updateSettings({...settings,theme})};
  const refresh=useCallback(async()=>{
    // Digest may derive from the current provider publication; refresh independently.
    const settled=await Promise.allSettled([refreshArticles(true),refreshWeather?.(true),refreshDigest()]);
    return {ok:settled.some(x=>x.status==='fulfilled'&&x.value?.ok!==false)};
  },[refreshArticles,refreshWeather,refreshDigest]);
  return {breaking,digest,themeToggleProps,refresh,activeCity};
}
