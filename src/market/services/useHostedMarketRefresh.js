import {useCallback, useEffect, useRef, useState} from 'react';
import {getMarketSessionState} from '../../utils/marketSession.js';

export const HOSTED_MARKET_REFRESH_MS = 5 * 60_000;

export function canRefreshHostedMarket({now, tradingHolidays, visible, online}) {
  return visible && online && getMarketSessionState({now, tradingHolidays}).withinContinuousHours;
}

export function useHostedMarketRefresh(enabled, withinContinuousHours, tradingHolidays) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const refreshedAt = useRef(0);
  const reload = useCallback(()=>{
    if(!enabled||navigator.onLine===false) return;
    refreshedAt.current=Date.now();
    setReloadKey(key=>key+1);
  },[enabled]);

  useEffect(()=>{
    if(!enabled) return;
    refreshedAt.current=Date.now();
    const wake=()=>{
      if(document.visibilityState==='visible'&&Date.now()-refreshedAt.current>=HOSTED_MARKET_REFRESH_MS) reload();
    };
    document.addEventListener('visibilitychange',wake);
    window.addEventListener('online',wake);
    window.addEventListener('pageshow',wake);
    return ()=>{
      document.removeEventListener('visibilitychange',wake);
      window.removeEventListener('online',wake);
      window.removeEventListener('pageshow',wake);
    };
  },[enabled,reload]);

  useEffect(()=>{
    if(!enabled || !withinContinuousHours) return;
    const timer=window.setInterval(()=>{
      const now=new Date();
      if(now.getTime()-refreshedAt.current<HOSTED_MARKET_REFRESH_MS) return;
      if(canRefreshHostedMarket({
        now, tradingHolidays,
        visible:document.visibilityState==='visible', online:navigator.onLine!==false,
      })){
        refreshedAt.current=now.getTime();
        setRefreshKey(key=>key+1);
      }
    },HOSTED_MARKET_REFRESH_MS);
    return ()=>window.clearInterval(timer);
  },[enabled,withinContinuousHours,tradingHolidays]);
  return {refreshKey,reloadKey,reload,autoActive:enabled&&withinContinuousHours};
}
