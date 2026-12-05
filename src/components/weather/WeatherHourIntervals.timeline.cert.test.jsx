// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WeatherHourIntervals from './WeatherHourIntervals.jsx';

afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); });

describe('Weather Timeline presentation shared by Quick and full views',()=>{
  it('shares the interval preference both ways and advances city time without replacing forecast data',()=>{
    vi.useFakeTimers();
    const now = Date.parse('2026-12-05T19:59:50Z');
    vi.setSystemTime(now);
    const first = Date.parse('2026-12-05T23:00:00Z');
    const cityData = { timezone:'Asia/Muscat',fetchedAt:now,hourly24:Array.from({length:12},(_,i)=>({
      localTime:new Date(first+i*3600000).toISOString().slice(0,16),temp:25,precip:.1,prob:35,iconId:'day_clear',
    })) };
    const read = scope=>within(screen.getByTestId(scope));
    render(<><div data-testid="quick"><WeatherHourIntervals cityData={cityData} compact/></div>
      <div data-testid="full"><WeatherHourIntervals cityData={cityData}/></div></>);
    expect(read('quick').getByText('23:00')).toBeTruthy();
    expect(read('full').getByText('23:00')).toBeTruthy();
    fireEvent.click(read('quick').getByRole('button',{name:'4h'}));
    expect(read('full').getByRole('button',{name:'4h'}).getAttribute('aria-pressed')).toBe('true');
    act(()=>vi.advanceTimersByTime(15000));
    expect(read('quick').getByText('00:00')).toBeTruthy();
    expect(read('full').getByText('00:00')).toBeTruthy();
    expect(read('quick').queryByText('23:00')).toBeNull();
    fireEvent.click(read('full').getByRole('button',{name:'2h'}));
    expect(read('quick').getByRole('button',{name:'2h'}).getAttribute('aria-pressed')).toBe('true');
  });
});
