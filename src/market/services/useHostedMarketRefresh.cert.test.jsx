// @vitest-environment jsdom
import {act,renderHook} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {canRefreshHostedMarket,HOSTED_MARKET_REFRESH_MS,useHostedMarketRefresh} from './useHostedMarketRefresh.js';

describe('hosted market refresh',()=>{
  afterEach(()=>{
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('follows IST regular hours and qualified closures',()=>{
    const eligible=(time,options)=>canRefreshHostedMarket({now:new Date(time),visible:true,online:true,...options});
    expect(eligible('2026-12-21T09:14:59+05:30')).toBe(false);
    expect(eligible('2026-12-21T09:15:00+05:30')).toBe(true);
    expect(eligible('2026-12-21T15:29:59+05:30')).toBe(true);
    expect(eligible('2026-12-21T15:30:00+05:30')).toBe(false);
    expect(eligible('2026-12-25T10:00:00+05:30')).toBe(false);
    expect(eligible('2026-11-08T10:00:00+05:30')).toBe(false);
    expect(eligible('2026-12-21T10:00:00+05:30',{visible:false})).toBe(false);
    expect(eligible('2026-12-21T10:00:00+05:30',{online:false})).toBe(false);
  });

  it('ticks only while enabled and rechecks the time at the tick',()=>{
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T15:20:00+05:30'));
    vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
    vi.spyOn(navigator,'onLine','get').mockReturnValue(true);
    const {result,rerender,unmount}=renderHook(({enabled})=>useHostedMarketRefresh(enabled,true),{initialProps:{enabled:true}});
    expect(result.current.refreshKey).toBe(0);
    act(()=>vi.advanceTimersByTime(HOSTED_MARKET_REFRESH_MS));
    expect(result.current.refreshKey).toBe(1);
    act(()=>vi.advanceTimersByTime(HOSTED_MARKET_REFRESH_MS));
    expect(result.current.refreshKey).toBe(1);
    rerender({enabled:false});
    expect(vi.getTimerCount()).toBe(0);
    unmount();
  });

  it('reloads on an eligible foreground return or manual refresh, including after close',()=>{
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T18:00:00+05:30'));
    const visibility=vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden');
    const online=vi.spyOn(navigator,'onLine','get').mockReturnValue(true);
    const {result,rerender}=renderHook(({enabled})=>useHostedMarketRefresh(enabled,false),{initialProps:{enabled:true}});
    const wake=()=>act(()=>document.dispatchEvent(new Event('visibilitychange')));
    act(()=>vi.advanceTimersByTime(HOSTED_MARKET_REFRESH_MS));
    wake();
    expect(result.current.reloadKey).toBe(0);

    visibility.mockReturnValue('visible');
    online.mockReturnValue(false);
    wake();
    expect(result.current.reloadKey).toBe(0);
    online.mockReturnValue(true);
    act(()=>window.dispatchEvent(new Event('online')));
    expect(result.current.reloadKey).toBe(1);
    wake();
    expect(result.current.reloadKey).toBe(1);
    act(()=>result.current.reload());
    expect(result.current.reloadKey).toBe(2);
    expect(result.current.refreshKey).toBe(0);
    rerender({enabled:false});
    act(()=>result.current.reload());
    expect(result.current.reloadKey).toBe(2);
  });
});
