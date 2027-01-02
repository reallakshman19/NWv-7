// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WeatherProvider, useWeather } from './WeatherContext.jsx';
import QuickWeather from '../components/QuickWeather.jsx';
import { forecastAge } from '../components/weather/forecastAge.js';

const mocks = vi.hoisted(() => ({ forecast: vi.fn(), settings: {} }));
vi.mock('../services/weatherService', () => ({ fetchWeather: mocks.forecast }));
vi.mock('./SettingsContext', () => ({ useSettings: () => ({ settings: mocks.settings, updateSettings: () => true }) }));
vi.mock('../utils/storage', async original => ({ ...await original(), getSettings: () => mocks.settings }));

const MINUTE = 60_000;
const row = (temp, minutesOld, sourceMode) => ({ fetchedAt: Date.now() - minutesOld * MINUTE, sourceMode, current: { temp, condition: 'Clear' } });
const publish = minutesOld => {
  const value = { fetchedAt: Date.now() - minutesOld * MINUTE, chennai: row(26, minutesOld, 'snapshot'), muscat: row(21, minutesOld, 'snapshot') };
  globalThis.fetch = vi.fn(async url => String(url).includes('weather_snapshot.json')
    ? new Response(JSON.stringify(value), { status: 200 }) : new Response('', { status: 404 }));
};
const downloads = () => globalThis.fetch.mock.calls.filter(([url]) => String(url).includes('weather_snapshot.json')).length;
function View() {
  const { weatherData, cityForecastState } = useWeather();
  return <output data-testid="seen">{['chennai', 'muscat'].map(city => `${city}:${weatherData?.[city]?.current?.temp ?? '-'}:${cityForecastState?.[city] ?? '-'}`).join(' ')}</output>;
}
const open = () => render(<WeatherProvider><View /></WeatherProvider>);
const seen = () => screen.getByTestId('seen').textContent;

describe('a slow weather service', () => {
  const realFetch = globalThis.fetch;
  let answer;
  beforeEach(() => {
    localStorage.clear();
    mocks.settings = { weather: { cities: ['chennai', 'muscat'], activeCity: 'chennai', models: {} }, sections: { weather: true } };
    answer = {};
    mocks.forecast.mockReset().mockImplementation(city => new Promise((resolve, reject) => { answer[city] = { resolve, reject }; }));
  });
  afterEach(() => { cleanup(); globalThis.fetch = realFetch; });

  it('shows the published forecast while it waits, then the live one', async () => {
    publish(40);
    open();
    await waitFor(() => expect(seen()).toBe('chennai:26:checking muscat:21:checking'), { timeout: 3000 });
    await act(async () => answer.chennai.resolve(row(29, 0, 'live')));
    await act(async () => answer.muscat.resolve(row(23, 0, 'live')));
    expect(seen()).toBe('chennai:29:available muscat:23:available');
  });

  it('tells the age on the weather card of Main too', async () => {
    publish(40);
    render(<WeatherProvider><QuickWeather /></WeatherProvider>);
    await waitFor(() => expect(screen.getByText('40 min old, updating…')).toBeTruthy(), { timeout: 3000 });
    await act(async () => answer.chennai.resolve(row(29, 0, 'live')));
    expect(screen.queryByText(/ old/)).toBeNull();
  });

  it('keeps the published forecast when the service fails', async () => {
    publish(40);
    open();
    await waitFor(() => expect(seen()).toContain('chennai:26'), { timeout: 3000 });
    await act(async () => answer.chennai.reject(new Error('down')));
    expect(seen()).toContain('chennai:26:retained');
  });

  it('never shows a published forecast older than four hours as the present weather', async () => {
    publish(5 * 60);
    open();
    await waitFor(() => expect(downloads()).toBeGreaterThan(0), { timeout: 3000 });
    await act(async () => { await new Promise(done => setTimeout(done, 50)); });
    expect(seen()).toBe('chennai:-:checking muscat:-:checking');
  });

  it('does not download it when the service answers at once', async () => {
    publish(40);
    mocks.forecast.mockImplementation(async city => row(city === 'chennai' ? 29 : 23, 0, 'live'));
    open();
    await waitFor(() => expect(seen()).toBe('chennai:29:available muscat:23:available'));
    await act(async () => { await new Promise(done => setTimeout(done, 400)); });
    expect(downloads()).toBe(0);
  });

  it('still asks for the live forecast after the list of cities changes', async () => {
    publish(40);
    const { rerender } = open();
    await waitFor(() => expect(seen()).toContain('chennai:26'), { timeout: 3000 });
    const asked = mocks.forecast.mock.calls.filter(([city]) => city === 'chennai').length;
    mocks.settings = { ...mocks.settings, weather: { ...mocks.settings.weather, cities: ['chennai'] } };
    rerender(<WeatherProvider><View /></WeatherProvider>);
    await waitFor(() => expect(mocks.forecast.mock.calls.filter(([city]) => city === 'chennai').length).toBe(asked + 1));
  });
});

describe('the age of a forecast', () => {
  const now = 1_800_000_000_000;
  const made = (minutes, extra) => ({ current: { temp: 20 }, fetchedAt: now - minutes * MINUTE, sourceMode: 'snapshot', ...extra });
  it('is told for a stored forecast, and for a live one only while a newer is fetched', () => {
    expect(forecastAge(made(40), true, { now })).toBe('Forecast 40 min old, updating…');
    expect(forecastAge(made(135), false, { now })).toBe('Forecast 2h 15m old');
    expect(forecastAge(made(3, { sourceMode: 'live' }), false, { now })).toBe('');
    expect(forecastAge(made(3, { sourceMode: 'live' }), true, { now })).toBe('Forecast 3 min old, updating…');
    expect(forecastAge(made(40), true, { now, short: true })).toBe('40 min old, updating…');
    expect(forecastAge(null, true, { now })).toBe('');
  });
});
