import {useEffect, useState} from 'react';
import {getMarketSessionState} from '../../utils/marketSession.js';

export const HOSTED_MARKET_REFRESH_MS = 5 * 60_000;

export function canRefreshHostedMarket({now, tradingHolidays, visible, online}) {
  return visible && online && getMarketSessionState({now, tradingHolidays}).withinContinuousHours;
}

export function useHostedMarketRefresh(enabled, withinContinuousHours, tradingHolidays) {
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(()=>{
    if(!enabled || !withinContinuousHours) return;
    const timer=window.setInterval(()=>{
      if(canRefreshHostedMarket({
        now:new Date(), tradingHolidays,
        visible:document.visibilityState==='visible', online:navigator.onLine!==false,
      })) setRefreshKey(key=>key+1);
    },HOSTED_MARKET_REFRESH_MS);
    return ()=>window.clearInterval(timer);
  },[enabled,withinContinuousHours,tradingHolidays]);
  return {refreshKey,autoActive:enabled&&withinContinuousHours};
}
