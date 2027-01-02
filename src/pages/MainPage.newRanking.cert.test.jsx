// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newRankingPreference } from '../utils/newRankingPreference.js';
import MainPage from './MainPage.jsx';

const state = vi.hoisted(() => ({ main: null, lists: {}, load: null, loaded: 0, critique: {}, withReports: story => story }));
const nothing = vi.hoisted(() => () => ({ default: () => null }));
vi.mock('../viewModels/useMainTabViewModel.js', async original => ({ ...await original(), useMainTabViewModel: () => state.main }));
vi.mock('../viewModels/useDailyDigestSectionViewModel.js', () => ({ useDailyDigestSectionViewModel: () => ({ hasCards: false, loading: false, availability: 'UNKNOWN', error: null, refresh: () => {} }) }));
vi.mock('../services/newMainRanking/load.js', () => { state.loaded += 1; return { loadNewMainLists: (...args) => state.load(...args) }; });
vi.mock('../components/NewsSection', () => ({ default: props => { state.lists[props.id] = props.news; state.critique[props.id] = props.critique; return <section data-testid={props.id}>{props.news.map(row => row.title).join('|')}</section>; } }));
vi.mock('../components/Header', nothing);
vi.mock('../components/BreakingNews', () => ({ default: ({ items }) => { state.lists.breaking = items; return null; } }));
vi.mock('../features/home/Trending.jsx', () => ({ default: ({ topics }) => { state.lists.trending = topics; return null; } }));
vi.mock('../components/travel/TravelLocalStories.jsx', () => ({ default: ({ newsData }) => { state.lists.travel = newsData; return null; } }));
vi.mock('../components/QuickWeather', nothing);
vi.mock('../features/home/SectionsReadingFallback.jsx', nothing);
vi.mock('../components/SectionNavigator', nothing);
vi.mock('../components/travel/TravelLocationBanner.jsx', nothing);
vi.mock('../components/SectionsDataSourceToggle.jsx', () => ({ default: () => null, SectionsFallbackIcon: () => null }));
vi.mock('../components/DataStateBoundary.jsx', () => ({ default: ({ children }) => children() }));
vi.mock('../hooks/useProductionReadiness.js', () => ({ useProductionReadiness: () => {} }));
vi.mock('../hooks/useMediaQuery', () => ({ useMediaQuery: () => ({ isWebView: false }) }));
vi.mock('../hooks/usePullToRefresh', () => ({ usePullToRefresh: () => ({ pullDistance: 0, refreshing: false }) }));

const rows = (name, count = 2) => Array.from({ length: count }, (_, at) => ({ id: `${name}-${at}`, title: `${name} ${at}`, url: `https://example.com/${name}/${at}` }));
const renderMain = () => render(<MemoryRouter><MainPage /></MemoryRouter>);
const today = () => ({
  'top-stories': state.main.latestStories, 'world-news': state.main.newsData.world, 'india-news': state.main.newsData.india,
  'chennai-news': state.main.prioritizedNewsData.chennai, 'local-news': state.main.prioritizedNewsData.local,
  breaking: state.main.breakingNews, trending: state.main.toplineContent.topics, travel: state.main.prioritizedNewsData,
});
const expectToday = () => { for (const [id, list] of Object.entries(today())) expect(state.lists[id], id).toBe(list); };
const choice = name => screen.queryByRole('button', { name });

beforeEach(() => {
  state.lists = {};
  state.load = vi.fn(async () => ({ lists: { topStories: rows('new top', 12), world: rows('new world'), india: rows('new india'), chennai: rows('new chennai'), local: rows('new local') }, withReports: state.withReports }));
  state.critique = {};
  const section = { enabled: true, count: 5 };
  state.main = {
    envelope: {}, datasetEnvelope: { ok: true }, loading: false, isLoading: false, uiMode: 'classic', currentSegment: {}, navSections: [], sectionHealthSummaries: {},
    settings: { customSortTopStories: false }, sections: { world: section, india: section, chennai: section, local: section },
    latestStories: rows('top'), newsData: { world: rows('world'), india: rows('india') }, prioritizedNewsData: { chennai: rows('chennai'), local: rows('local') },
    breakingNews: rows('breaking'), toplineContent: { topics: rows('topic') }, topStoriesPresentation: { expanded: false, collapsed: false }, setTopStoriesPresentation: () => {}, refreshAll: async () => ({ ok: true }),
  };
});
afterEach(() => { cleanup(); act(() => newRankingPreference.set(false)); });

it('changes nothing on Main while the switch is off', async () => {
  const { container } = renderMain();
  await act(async () => {});
  expectToday();
  expect(container.querySelector('.ranking-switch')).toBeNull();
  expect(state.critique['top-stories']).toBeNull();
  expect(state.load).not.toHaveBeenCalled();
  expect(state.loaded).toBe(0);
});

it('shows the new ranking when on, goes back to today\'s with one press, and leaves the rest of Main alone', async () => {
  act(() => newRankingPreference.set(true));
  renderMain();
  await waitFor(() => expect(screen.getByTestId('top-stories').textContent).toMatch(/^new top 0/));
  for (const name of ['world', 'india', 'chennai', 'local']) expect(screen.getByTestId(`${name}-news`).textContent).toBe(`new ${name} 0|new ${name} 1`);
  for (const id of ['breaking', 'trending', 'travel']) expect(state.lists[id], id).toBe(today()[id]);
  await userEvent.click(choice('Today\'s ranking'));
  expectToday();
  // The critique works beside both rankings, and only in Top Stories.
  expect(state.critique['top-stories']).toEqual({ state: 'ready', withReports: state.withReports, related: null });
  expect(state.critique['world-news']).toBeUndefined();
  await userEvent.click(choice('New ranking'));
  expect(screen.getByTestId('world-news').textContent).toMatch(/^new world/);
  act(() => newRankingPreference.set(false));
  expectToday();
  expect(choice('New ranking')).toBeNull();
});

it('keeps today\'s ranking and says so when the new one fails', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  state.load = vi.fn(async () => { throw new Error('offline'); });
  act(() => newRankingPreference.set(true));
  renderMain();
  await screen.findByText(/can't read this edition/);
  expectToday();
});
