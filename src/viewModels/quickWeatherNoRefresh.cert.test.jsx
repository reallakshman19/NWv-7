// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsProvider, useSettings } from '../context/SettingsContext.jsx';
import { WeatherProvider, useWeather } from '../context/WeatherContext.jsx';
import { NewsProvider, useNews } from '../context/NewsContext.jsx';
import QuickWeather from '../components/QuickWeather.jsx';
import TravelLocalStories from '../components/travel/TravelLocalStories.jsx';
import { getSettings, saveSettings } from '../utils/storage.js';
import { useMainTabViewModel } from './useMainTabViewModel.js';

const mocks = vi.hoisted(() => ({
  forecast: vi.fn(), news: vi.fn(), localNews: vi.fn(), segmentId: 'morning',
}));
vi.mock('../services/weatherService', () => ({ fetchWeather: mocks.forecast }));
vi.mock('../data/datasets/sectionsDataset.js', () => ({ load: mocks.news }));
vi.mock('../adapters/breakingSnapshotFetcher', () => ({ loadFreshBreakingItems: async () => [] }));
vi.mock('../services/travelNewsIngestion.js', async original => ({
  ...await original(), fetchTravelNewsPayload: mocks.localNews,
}));
vi.mock('../context/SegmentContext', () => ({ useSegment: () => ({ currentSegment: { id: mocks.segmentId } }) }));
vi.mock('../utils/toplineGenerator', () => ({ generateTopline: () => null }));
vi.mock('../runtime/runtimeCapabilities.js', async original => ({
  ...await original(), getRuntimeCapabilities: () => ({ allowRemoteSettingsSync: false, isStaticHost: true }),
}));

const forecastFor = (name, temp) => ({
  name, fetchedAt: Date.now(), sourceMode: 'live',
  current: { temp, condition: 'Clear', feelsLike: temp },
});
const cityTemperatures = { chennai: 30, trichy: 33, muscat: 25 };
const localStory = (locationKey, title) => ({
  locationKey, stories: [{
    id: title, title, url: 'https://example.org/news/' + locationKey,
    source: 'Published News', publishedAt: new Date().toISOString(),
  }],
});
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { resolve, promise };
};

function MainHarness() {
  const model = useMainTabViewModel();
  const { settingsVersion } = useSettings();
  const { activeCity } = useWeather();
  const { lastSyncReason, newsData } = useNews();
  return (
    <>
      <QuickWeather />
      <TravelLocalStories profile={model.travelLocationProfile} newsData={model.prioritizedNewsData} />
      <output data-testid="active-city">{activeCity}</output>
      <output data-testid="settings-version">{settingsVersion}</output>
      <output data-testid="sections-reason">{lastSyncReason}</output>
      <output data-testid="world">{newsData.world?.[0]?.title}</output>
    </>
  );
}

function Shell() {
  return (
    <SettingsProvider><WeatherProvider lazy><NewsProvider><MainHarness /></NewsProvider></WeatherProvider></SettingsProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  mocks.segmentId = 'morning';
  mocks.forecast.mockReset().mockImplementation(async city => forecastFor(city, cityTemperatures[city]));
  mocks.news.mockReset().mockResolvedValue({
    ok: true, source: 'snapshot', freshness: 'fresh',
    data: { sections: { world: [{ title: 'Keep World content' }] }, frontPage: [] },
  });
  mocks.localNews.mockReset().mockImplementation(async ({ profile }) => ({ locationKey: profile.key, stories: [] }));
  const base = getSettings();
  expect(saveSettings({
    ...base,
    weather: { ...base.weather, cities: ['chennai', 'trichy', 'muscat'], activeCity: 'chennai' },
    travelLocation: { city: 'colombo', enabled: true, prioritizeStories: true },
  })).toBe(true);
});

afterEach(() => { cleanup(); localStorage.clear(); });

describe('Quick Weather refresh isolation', () => {
  it('keeps the current document and World steady on city changes; ignores a late previous-city response', async () => {
    const trichy = deferred();
    const muscat = deferred();
    mocks.localNews.mockImplementation(({ profile }) => profile.key === 'trichy'
      ? trichy.promise : profile.key === 'muscat' ? muscat.promise : Promise.resolve({ stories: [] }));
    const initialUrl = window.location.href;
    render(<Shell />);
    await waitFor(() => {
      expect(screen.getByTestId('world').textContent).toBe('Keep World content');
      expect(mocks.forecast).toHaveBeenCalledTimes(3);
      expect(screen.getByTestId('sections-reason').textContent).toBe('boot');
    });
    const forecast = screen.getByRole('navigation', { name: 'Weather cities' });
    fireEvent.click(within(forecast).getByRole('button', { name: /Trichy/ }));
    fireEvent.click(within(forecast).getByRole('button', { name: /Muscat/ }));
    expect(screen.getByTestId('active-city').textContent).toBe('muscat');
    expect(within(forecast).getByRole('button', { name: /Muscat/ }).getAttribute('aria-current')).toBe('true');
    const selectedCity = document.querySelector('[data-quick-weather]');
    expect(within(selectedCity).getByText('Muscat', { selector: '.qw-active-city strong' })).toBeTruthy();
    expect(within(selectedCity).getByText(/Currently 25.*and clear/)).toBeTruthy();
    expect(within(selectedCity).queryByText(/Currently 30.*and clear/)).toBeNull();
    expect(forecast.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    expect(forecast.querySelector('[aria-current="true"] .wcs-chip__selected-mark')).not.toBeNull();
    expect(screen.getByTestId('settings-version').textContent).toBe('0');
    expect(getSettings().weather.activeCity).toBe('muscat');
    expect(getSettings().travelLocation.city).toBe('colombo');
    expect(mocks.localNews.mock.calls.find(([request]) => request.profile.key === 'trichy')[0].signal.aborted).toBe(true);
    await act(async () => { muscat.resolve(localStory('muscat', 'Muscat Municipality opens a new traffic interchange')); });
    await act(async () => { trichy.resolve(localStory('trichy', 'Trichy corporation announces a new bus route')); });
    expect(screen.getByText('Muscat Municipality opens a new traffic interchange')).toBeTruthy();
    expect(screen.queryByText('Trichy corporation announces a new bus route')).toBeNull();
    expect(mocks.forecast).toHaveBeenCalledTimes(3);
    expect(mocks.news).toHaveBeenCalledTimes(1);
    expect(window.location.href).toBe(initialUrl);
  });

  it('leaves actual segment transitions wired without replaying them for a weather result', async () => {
    const first = deferred();
    mocks.forecast.mockImplementation(city => city === 'chennai' ? first.promise : Promise.resolve(forecastFor(city, cityTemperatures[city])));
    const app = render(<Shell />);
    await waitFor(() => expect(mocks.forecast).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(within(screen.getByRole('button', { name: /Muscat/ })).getByText('25°')).toBeTruthy());
    await act(async () => { first.resolve(forecastFor('chennai', 30)); });
    expect(mocks.news).toHaveBeenCalledTimes(1);

    mocks.segmentId = 'noon';
    app.rerender(<Shell />);
    await waitFor(() => expect(screen.getByTestId('sections-reason').textContent).toBe('segment-change'));
    expect(mocks.news).toHaveBeenCalledTimes(2);
    expect(mocks.forecast).toHaveBeenCalledTimes(3);
  });

  it('joins overlapping roster refreshes and rejects an older roster completing after replacement', async () => {
    const oldTrichy = deferred();
    const newColombo = deferred();
    const events = [];
    mocks.forecast.mockImplementation((city, { signal }) => {
      events.push({ city, signal });
      if (city === 'trichy') return oldTrichy.promise;
      if (city === 'colombo') return newColombo.promise;
      return Promise.resolve(forecastFor(city, cityTemperatures[city]));
    });
    function ForecastProbe() {
      const { weatherData, refreshWeather, loading } = useWeather();
      const { updateSettings } = useSettings();
      return (
        <>
          <button type="button" onClick={() => {
            const base = getSettings();
            updateSettings({ ...base, weather: { ...base.weather, cities: ['chennai', 'colombo', 'muscat'] } });
          }}>Replace Trichy</button>
          <button type="button" onClick={() => { refreshWeather(false); }}>Resume</button>
          <output data-testid="weather-roster">{Object.keys(weatherData || {}).join(',')}</output>
          <output data-testid="weather-loading">{String(loading)}</output>
        </>
      );
    }
    render(<SettingsProvider><WeatherProvider><ForecastProbe /></WeatherProvider></SettingsProvider>);
    await waitFor(() => expect(events).toHaveLength(3));
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(events).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Replace Trichy' }));
    await waitFor(() => expect(events.map(({ city }) => city)).toEqual(['chennai', 'trichy', 'muscat', 'colombo']));
    expect(events.find(({ city }) => city === 'trichy').signal.aborted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    await act(async () => { newColombo.resolve(forecastFor('colombo', 29)); });
    expect(screen.getByTestId('weather-roster').textContent).toBe('chennai,colombo,muscat');
    await act(async () => { oldTrichy.resolve(forecastFor('trichy', 34)); });
    expect(screen.getByTestId('weather-roster').textContent).toBe('chennai,colombo,muscat');
    expect(screen.getByTestId('weather-loading').textContent).toBe('false');
    expect(events).toHaveLength(4);
  });
  it('settles the selected outage while another forecast is still pending and never refreshes on selection', async () => {
    const slow = deferred();
    mocks.forecast.mockImplementation(city => city === 'chennai' ? Promise.reject(Error('offline'))
      : city === 'trichy' ? slow.promise : Promise.resolve(forecastFor(city,25)));
    render(<Shell />);
    expect(await screen.findByText(/No forecast for selected city/)).toBeTruthy();
    const forecast = screen.getByRole('navigation', { name: 'Weather cities' });
    fireEvent.click(within(forecast).getByRole('button', { name: /Trichy/ }));
    expect(screen.getByText('Loading forecast…')).toBeTruthy();
    fireEvent.click(within(forecast).getByRole('button', { name: /Muscat/ }));
    expect(screen.getByText('25°C')).toBeTruthy();
    await act(async () => { slow.resolve(forecastFor('trichy',33)); });
    expect(screen.getByText('25°C')).toBeTruthy();
    expect(screen.queryByText('33°C')).toBeNull();
    expect(mocks.forecast).toHaveBeenCalledTimes(3);
    expect(mocks.news).toHaveBeenCalledTimes(1);
  });

});
